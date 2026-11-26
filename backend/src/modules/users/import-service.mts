import crypto from "node:crypto";
import { Prisma, Role } from "@prisma/client.ts";
import { prisma } from "@/lib/prisma.mts";
import BcryptService from "@/lib/brcypt.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import { assertCanAddAgent, requireOrganizationId } from "@/lib/planLimits.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import JWTService from "@/lib/jwt.mts";
import { appPublicUrl } from "@/lib/appBranding.mts";
import MailService from "@/utils/mailer.mts";
import AuditService from "@/utils/audit.service.mts";
import { ActorType, AuditAction } from "@prisma/client.ts";
import type { EmployeeImportRequestDtoType } from "./dto.mts";
import { normalizeIndianMobile, dateValue } from "./import-utils.mts";

type Row={rowNumber:number;values:Record<string,unknown>;status:"valid"|"invalid"|"duplicate"|"existing";issues:string[];normalized?:Record<string,unknown>};
const trim=(v:unknown)=>typeof v==="string"?v.trim().replace(/\s+/g," "):v==null?"":String(v).trim();
function safeDate(v:unknown,field:string):string|undefined{
 if(v==null||trim(v)==="")return undefined;
 const s=dateValue(v); if(!s)throw new Error(`${field} must be YYYY-MM-DD or DD/MM/YYYY (day/month/year)`);
 const indiaToday=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 if(field==="Date of Birth"&&s>indiaToday)throw new Error("Date of Birth cannot be in the future");
 return s;
}
function normalize(r:Record<string,unknown>,i:number,defaultRole:string,defaultBranch?:string|null):Row{
 const values={...r},issues:string[]=[],normalized:Record<string,unknown>={};
 if(Object.values(r).some(value=>String(value??"").startsWith("[Formula cells are not accepted")))issues.push("Formula cells are not accepted; paste the calculated value");
 if(Array.isArray(r.importIssues))issues.push(...r.importIssues.map(String));
 const fullName=trim(r.fullName),email=trim(r.email).toLowerCase(),phone=normalizeIndianMobile(r.phone);
 if(fullName.length<2||fullName.length>100)issues.push("Enter a name between 2 and 100 characters");
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)issues.push("Enter a valid email address");
 if(!phone)issues.push("Enter a valid Indian mobile number");
 if(trim(r.city).length>100)issues.push("City must be 100 characters or fewer");
 if(trim(r.address).length>1000)issues.push("Address must be 1,000 characters or fewer");
 normalized.fullName=fullName; normalized.email=email; normalized.phone=phone??trim(r.phone);
 normalized.city=trim(r.city)||undefined; normalized.address=trim(r.address)||undefined;
 try{normalized.joinDate=safeDate(r.joinDate,"Joining Date")}catch(e){issues.push((e as Error).message)}
 try{normalized.dob=safeDate(r.dob,"Date of Birth")}catch(e){issues.push((e as Error).message)}
 normalized.orgRoleId=trim(r.orgRoleId)||defaultRole; normalized.branchId=trim(r.branchId)||defaultBranch||null;
 if(Array.isArray(r.importIssues))normalized.importIssues=r.importIssues;
 return {rowNumber:Number(r.rowNumber)||i+1,values,status:issues.length?"invalid":"valid",issues,normalized};
}
async function enrich(rows:Row[],organizationId:string){
 const candidates=rows.filter(r=>r.status==="valid");
 const emailSeen=new Map<string,Row[]>(),phoneSeen=new Map<string,Row[]>();
 candidates.forEach(r=>{const n=r.normalized!; const email=String(n.email),phone=String(n.phone);emailSeen.set(email,[...(emailSeen.get(email)??[]),r]);phoneSeen.set(phone,[...(phoneSeen.get(phone)??[]),r]);});
 for(const matches of [...emailSeen.values(),...phoneSeen.values()])if(matches.length>1)matches.forEach(r=>{r.status="duplicate";r.issues.push("Duplicate email or mobile number in this file");});
 const valid=rows.filter(r=>r.status==="valid"), emails=valid.map(r=>String(r.normalized!.email)),phones=valid.map(r=>String(r.normalized!.phone));
 if(valid.length){
  const [roles,branches,existing]=await Promise.all([
   prisma.orgRole.findMany({where:{organizationId,id:{in:[...new Set(valid.map(r=>String(r.normalized!.orgRoleId)))]}},select:{id:true,baseRole:true,portalAccess:true,slug:true}}),
   prisma.branch.findMany({where:{organizationId,id:{in:[...new Set(valid.map(r=>String(r.normalized!.branchId)).filter(Boolean))]},isActive:true},select:{id:true}}),
   prisma.user.findMany({where:{organizationId,OR:[{email:{in:emails}},{phone:{in:phones}}]},select:{email:true,phone:true}}),
  ]);
  for(const row of valid){const n=row.normalized!,role=roles.find(x=>x.id===n.orgRoleId),branchId=n.branchId as string|null;
   if(!role||role.baseRole!==Role.EMPLOYEE||!role.portalAccess||role.slug==="org-owner"){row.status="invalid";row.issues.push("Choose an employee role available to this organization");}
   if(branchId&&!branches.some(b=>b.id===branchId)){row.status="invalid";row.issues.push("Choose an active branch in this organization");}
   if(existing.some(x=>x.email===n.email||x.phone===n.phone)){row.status="existing";row.issues.push("An employee with this email or mobile already exists in this organization");}
  }
 }
 return rows;
}
function summarize(rows:Row[]){return {total:rows.length,valid:rows.filter(x=>x.status==="valid").length,invalid:rows.filter(x=>x.status==="invalid").length,duplicates:rows.filter(x=>x.status==="duplicate").length,existing:rows.filter(x=>x.status==="existing").length};}
function responseRow(r:Row){return {rowNumber:r.rowNumber,values:r.values,status:r.status,issues:r.issues,normalized:r.normalized};}
class EmployeeImportService{
 async validate(input:EmployeeImportRequestDtoType,actor:JWTPayload){const org=requireOrganizationId(actor.organizationId);const rows=input.records.map((r,i)=>normalize(r,i,input.defaultOrgRoleId,input.defaultBranchId));await enrich(rows,org);return {summary:summarize(rows),rows:rows.map(responseRow)};}
 async import(input:EmployeeImportRequestDtoType,actor:JWTPayload,ip?:string){
  const org=requireOrganizationId(actor.organizationId);const rows=input.records.map((r,i)=>normalize(r,i,input.defaultOrgRoleId,input.defaultBranchId));await enrich(rows,org);
  if(rows.some(r=>r.status!=="valid")&&!input.confirmSkipped)throw new AppError("Review and confirm skipped rows before importing",422);
  const candidates=rows.filter(r=>r.status==="valid");let created:{id:string;rowNumber:number;email:string}[]=[];
  if(candidates.length){
   try{created=await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT "id" FROM "organizations" WHERE "id" = ${org} FOR UPDATE`;
    const emails=candidates.map(r=>String(r.normalized!.email)),phones=candidates.map(r=>String(r.normalized!.phone));
    const conflicts=await tx.user.findMany({where:{organizationId:org,OR:[{email:{in:emails}},{phone:{in:phones}}]},select:{email:true,phone:true}});
    const safe=candidates.filter(r=>!conflicts.some(x=>x.email===r.normalized!.email||x.phone===r.normalized!.phone));
    candidates.filter(r=>!safe.includes(r)).forEach(r=>{r.status="existing";r.issues.push("An employee with this email or mobile already exists in this organization");});
    if(safe.length&&!input.confirmSkipped&&safe.length!==candidates.length)throw new AppError("Existing employee conflicts found. Review skipped rows and confirm again.",422);
    if(!safe.length)return [];
    await assertCanAddAgent(org,safe.length,tx);
    const roleIds=[...new Set(safe.map(r=>String(r.normalized!.orgRoleId)))];
    const roles=await tx.orgRole.findMany({where:{organizationId:org,id:{in:roleIds},baseRole:Role.EMPLOYEE,portalAccess:true},select:{id:true,slug:true}});
    if(roles.length!==roleIds.length)throw new AppError("An employee role is no longer available. Review the import and try again.",409);
    const branchIds=[...new Set(safe.map(r=>r.normalized!.branchId).filter((x):x is string=>typeof x==="string"&&!!x))];
    const branches=await tx.branch.findMany({where:{organizationId:org,id:{in:branchIds},isActive:true},select:{id:true}});
    if(branches.length!==branchIds.length)throw new AppError("A selected branch is no longer available. Review the import and try again.",409);
    const counter=await tx.idCounter.upsert({where:{organizationId_prefix:{organizationId:org,prefix:"EMP"}},update:{lastValue:{increment:safe.length}},create:{organizationId:org,prefix:"EMP",lastValue:safe.length},select:{lastValue:true}});
    const first=counter.lastValue-safe.length+1,done=[] as typeof created;
    for(let i=0;i<safe.length;i++){
     const r=safe[i],n=r.normalized!,plain=crypto.randomBytes(32).toString("hex"),passwordHash=await BcryptService.hashPassword(plain);
     const user=await tx.user.create({data:{employeeId:`EMP-${String(first+i).padStart(4,"0")}`,name:String(n.fullName),phone:String(n.phone),email:String(n.email),city:n.city as string|undefined,address:n.address as string|undefined,joinDate:n.joinDate?new Date(`${n.joinDate}T12:00:00.000Z`):undefined,dob:n.dob?new Date(`${n.dob}T00:00:00.000Z`):undefined,passwordHash,mustSetPassword:true,isActive:true,organizationId:org,orgRoleId:String(n.orgRoleId),role:Role.EMPLOYEE,branchId:(n.branchId as string|null)??null},select:{id:true,email:true}});
     if(n.branchId)await tx.branchMembership.create({data:{userId:user.id,branchId:String(n.branchId),isPrimary:true}});
     done.push({id:user.id,email:user.email,rowNumber:r.rowNumber});
    }
    return done;
   },{timeout:30_000});}catch(e){if(e instanceof AppError)throw e;if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==="P2002")throw new AppError("Some employees were added by another request. Validate the file again to review conflicts.",409);throw e;}
  }
  const inviteResults=await this.sendInvitations(created,actor);
  const summary={...summarize(rows),imported:created.length,skipped:rows.filter(r=>r.status!=="valid").length,invitationSent:inviteResults.sent,invitationFailed:inviteResults.failed.length};
  void AuditService.log({action:AuditAction.USER_CREATED,entityType:"EmployeeImport",entityId:"BULK",actorName:actor.name,actorType:ActorType.USER,performedByUserId:actor.id,organizationId:org,detail:{processed:rows.length,imported:created.length,skipped:summary.skipped,invitationSent:inviteResults.sent,invitationFailed:inviteResults.failed.length},ipAddress:ip}).catch(()=>{});
  return {summary,rows:rows.map(r=>({...responseRow(r),imported:rows.find(x=>x.rowNumber===r.rowNumber)?.status==="valid"&&r.status==="valid"&&created.some(x=>x.rowNumber===r.rowNumber)})),invitationFailures:inviteResults.failed};
 }
 private async sendInvitations(users:{id:string;email:string;rowNumber:number}[],actor:JWTPayload){
  const org=requireOrganizationId(actor.organizationId);let sent=0;const failed:{id:string;email:string;rowNumber:number}[]=[];
  for(let i=0;i<users.length;i+=5)await Promise.all(users.slice(i,i+5).map(async user=>{
   try{const current=await prisma.user.findFirst({where:{id:user.id,organizationId:org,mustSetPassword:true,isActive:true},select:{id:true,email:true,name:true,tokenVersion:true}});if(!current)throw new Error("Invitation account is not pending");
    const token=JWTService.signPasswordResetToken({userId:current.id,email:current.email,actorType:"USER",tokenVersion:current.tokenVersion});
    await MailService.sendUserInvitation(current.email,current.name,appPublicUrl(`/reset-password?flow=invite&token=${encodeURIComponent(token)}`));sent++;
   }catch{failed.push(user);}
  }));
  return {sent,failed};
 }
 async resendInvitations(ids:string[],actor:JWTPayload,ip?:string){
  const org=requireOrganizationId(actor.organizationId);const users=await prisma.user.findMany({where:{id:{in:[...new Set(ids)]},organizationId:org,role:Role.EMPLOYEE,isActive:true,mustSetPassword:true},select:{id:true,email:true,name:true}});
  if(users.length!==new Set(ids).size)throw new AppError("One or more pending invitations could not be found",404);
  for(const user of users)await prisma.user.update({where:{id:user.id},data:{tokenVersion:{increment:1}}});
  const result=await this.sendInvitations(users.map((u,i)=>({...u,rowNumber:i+1})),actor);
  void AuditService.log({action:AuditAction.USER_UPDATED,entityType:"EmployeeInvitations",entityId:"BULK",actorName:actor.name,actorType:ActorType.USER,performedByUserId:actor.id,organizationId:org,detail:{requested:users.length,sent:result.sent,failed:result.failed.length},ipAddress:ip}).catch(()=>{});
  return {sent:result.sent,failed:result.failed.map(x=>({id:x.id,email:x.email}))};
 }
 async legacyCreate(records:Record<string,unknown>[],actor:JWTPayload,ip?:string){
  const org=requireOrganizationId(actor.organizationId);const role=await prisma.orgRole.findFirst({where:{organizationId:org,slug:"agent",baseRole:Role.EMPLOYEE,portalAccess:true},select:{id:true}});
  if(!role)throw new AppError("Create an employee role before importing users",422);
  const branch=await prisma.branch.findFirst({where:{organizationId:org,isActive:true},orderBy:{createdAt:"asc"},select:{id:true}});
  const result=await this.import({records,defaultOrgRoleId:role.id,defaultBranchId:branch?.id,confirmSkipped:false},actor,ip);
  return {...result,count:result.summary.imported};
 }
}
export default new EmployeeImportService();
