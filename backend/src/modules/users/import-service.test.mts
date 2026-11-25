import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks=vi.hoisted(()=>({
 prisma:{
  $transaction:vi.fn(),
  orgRole:{findMany:vi.fn()},
  branch:{findMany:vi.fn()},
  user:{findMany:vi.fn(),findFirst:vi.fn(),update:vi.fn()},
 },
 assertCanAddAgent:vi.fn(),
 hashPassword:vi.fn(),
 sendUserInvitation:vi.fn(),
 signPasswordResetToken:vi.fn(),
 auditLog:vi.fn(),
}));
vi.mock("@/lib/prisma.mts",()=>({prisma:mocks.prisma}));
vi.mock("@/lib/planLimits.mts",()=>({assertCanAddAgent:mocks.assertCanAddAgent,requireOrganizationId:(id:string)=>{if(!id)throw new Error("organization required");return id;}}));
vi.mock("@/lib/brcypt.mts",()=>({default:{hashPassword:mocks.hashPassword}}));
vi.mock("@/utils/mailer.mts",()=>({default:{sendUserInvitation:mocks.sendUserInvitation}}));
vi.mock("@/lib/jwt.mts",()=>({default:{signPasswordResetToken:mocks.signPasswordResetToken}}));
vi.mock("@/utils/audit.service.mts",()=>({default:{log:mocks.auditLog}}));

import service from "./import-service.mts";

const actor={id:"admin1",name:"Admin",role:"ORG_ADMIN" as const,isSystemAdmin:false,superAdminLevel:null,tokenVersion:1,organizationId:"org-one",planCode:"BASIC",features:null,orgRoleId:"role-admin",orgRoleName:"Admin",orgRoleSlug:"org-owner",permissions:[],ticketVisibility:"ORGANIZATION" as const};
const role={id:"role-employee",baseRole:"EMPLOYEE",portalAccess:true,slug:"agent"};
const row=(overrides:Record<string,unknown>={})=>({rowNumber:2,fullName:"Asha Mehta",phone:"+91 98765-43210",email:" ASHA@Example.com ",city:"",address:"",joinDate:"15/04/2024",dob:"",...overrides});

function makeTx(){
 let nextId=0;
 return {
  $queryRaw:vi.fn().mockResolvedValue([]),
  user:{findMany:vi.fn().mockResolvedValue([]),create:vi.fn(async({data}:any)=>({id:`user-${++nextId}`,email:data.email}))},
  orgRole:{findMany:vi.fn().mockResolvedValue([role])},
  branch:{findMany:vi.fn().mockResolvedValue([{id:"branch-one"}])},
  idCounter:{upsert:vi.fn().mockResolvedValue({lastValue:1})},
  branchMembership:{create:vi.fn().mockResolvedValue({})},
 };
}
function setup(){
 const tx=makeTx();
 mocks.prisma.$transaction.mockImplementation(async(fn:any)=>fn(tx));
 mocks.prisma.orgRole.findMany.mockResolvedValue([role]);
 mocks.prisma.branch.findMany.mockResolvedValue([{id:"branch-one"}]);
 mocks.prisma.user.findMany.mockResolvedValue([]);
 mocks.prisma.user.findFirst.mockResolvedValue({id:"user-1",email:"asha@example.com",name:"Asha Mehta",tokenVersion:0});
 mocks.assertCanAddAgent.mockResolvedValue(undefined);
 mocks.hashPassword.mockResolvedValue("hash-only");
 mocks.signPasswordResetToken.mockReturnValue("one-time-secret-token");
 mocks.sendUserInvitation.mockResolvedValue(undefined);
 mocks.auditLog.mockResolvedValue(undefined);
 return tx;
}
const request=(records:Record<string,unknown>[],confirmSkipped=false)=>({records,defaultOrgRoleId:"role-employee",defaultBranchId:"branch-one",confirmSkipped});

describe("employee import service",()=>{
 beforeEach(()=>{vi.clearAllMocks();setup();});

 it("normalizes email/mobile/date and scopes conflict lookup to the active organization",async()=>{
  const result=await service.validate(request([row()]),actor);
  expect(result.rows[0].normalized).toMatchObject({email:"asha@example.com",phone:"9876543210",joinDate:"2024-04-15",city:undefined});
  expect(mocks.prisma.user.findMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({organizationId:"org-one"})}));
 });

 it("marks repeated email or phone records as duplicates",async()=>{
  const result=await service.validate(request([row(),row({rowNumber:3,email:"asha@example.com",phone:"9987654321"})]),actor);
  expect(result.summary.duplicates).toBe(2);
  expect(result.rows.every(r=>r.status==="duplicate")).toBe(true);
 });

 it("identifies existing accounts without returning another tenant's data",async()=>{
  mocks.prisma.user.findMany.mockResolvedValue([{email:"asha@example.com",phone:"9876543210"}]);
  const result=await service.validate(request([row()]),actor);
  expect(result.rows[0].status).toBe("existing");
  expect(JSON.stringify(result)).not.toContain("private-other-org");
  expect(mocks.prisma.user.findMany.mock.calls[0][0].where.organizationId).toBe("org-one");
 });

 it("requires explicit confirmation before skipping invalid rows",async()=>{
  await expect(service.import(request([row(),row({rowNumber:3,phone:"bad"})]),actor)).rejects.toMatchObject({statusCode:422});
  expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
 });

 it("imports valid rows and explicitly reports invalid rows when partial import is confirmed",async()=>{
  const tx=setup();
  const result=await service.import(request([row(),row({rowNumber:3,email:"bad-email"})],true),actor);
  expect(result.summary).toMatchObject({total:2,imported:1,skipped:1,invalid:1});
  expect(tx.user.create).toHaveBeenCalledTimes(1);
 });

 it("does not create the same account again when a confirmed import is retried",async()=>{
  const tx=setup();
  const existing={email:"asha@example.com",phone:"9876543210"};
  tx.user.findMany.mockResolvedValue([existing]);
  const result=await service.import(request([row()],true),actor);
  expect(result.summary).toMatchObject({imported:0,skipped:1,existing:1});
  expect(tx.user.create).not.toHaveBeenCalled();
  expect(mocks.sendUserInvitation).not.toHaveBeenCalled();
 });

 it("creates only confirmed valid employees with pending-password state and secure invitations",async()=>{
  const tx=setup();
  const result=await service.import(request([row({branchId:"branch-one"})]),actor,"127.0.0.1");
  expect(tx.$queryRaw).toHaveBeenCalled();
  expect(tx.user.create).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({organizationId:"org-one",role:"EMPLOYEE",mustSetPassword:true,isActive:true,email:"asha@example.com",phone:"9876543210",joinDate:new Date("2024-04-15T12:00:00.000Z")})}));
  expect(mocks.assertCanAddAgent).toHaveBeenCalledWith("org-one",1,tx);
  expect(mocks.sendUserInvitation).toHaveBeenCalledWith("asha@example.com","Asha Mehta",expect.stringContaining("flow=invite"));
  expect(JSON.stringify(result)).not.toContain("one-time-secret-token");
  expect(result.summary).toMatchObject({imported:1,invitationSent:1,skipped:0});
 });

 it("retains a safe pending account when invitation delivery fails",async()=>{
  const tx=setup();mocks.sendUserInvitation.mockRejectedValue(new Error("mail unavailable"));
  const result=await service.import(request([row()]),actor);
  expect(tx.user.create).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({mustSetPassword:true,isActive:true})}));
  expect(result.summary.invitationFailed).toBe(1);
  expect(result.invitationFailures).toHaveLength(1);
 });

 it("checks subscription quota inside the locked transaction",async()=>{
  const tx=setup();mocks.assertCanAddAgent.mockRejectedValue(new Error("employee limit"));
  await expect(service.import(request([row()]),actor)).rejects.toThrow("employee limit");
  expect(tx.$queryRaw).toHaveBeenCalled();
  expect(tx.user.create).not.toHaveBeenCalled();
 });

 it("rejects roles and branches outside the organization's allowed choices",async()=>{
  mocks.prisma.orgRole.findMany.mockResolvedValue([{...role,baseRole:"ORG_ADMIN"}]);
  mocks.prisma.branch.findMany.mockResolvedValue([]);
  const result=await service.validate(request([row()]),actor);
  expect(result.rows[0].status).toBe("invalid");
  expect(result.rows[0].issues.join(" ")).toMatch(/employee role|active branch/i);
 });

 it("rejects future dates of birth and accepts blank optional fields",async()=>{
  const [future,optional]=await Promise.all([
   service.validate(request([row({dob:"31/12/2099"})]),actor),
   service.validate(request([row({city:"",address:"",joinDate:"",dob:""})]),actor),
  ]);
  expect(future.rows[0].status).toBe("invalid");
  expect(future.rows[0].issues.join(" ")).toMatch(/future/i);
  expect(optional.rows[0].status).toBe("valid");
  expect(optional.rows[0].normalized).toMatchObject({city:undefined,address:undefined,joinDate:undefined,dob:undefined});
 });

 it("rejects formula-derived values in optional fields",async()=>{
  const result=await service.validate(request([row({city:"[Formula cells are not accepted; paste the calculated value]"})]),actor);
  expect(result.rows[0].status).toBe("invalid");
  expect(result.rows[0].issues.join(" ")).toMatch(/formula cells/i);
 });
});
