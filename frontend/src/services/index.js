import https from "./https";

class Services {
  /** Organization portal — admins + agents */
  static loginAsOrgMember = (payload) => https.post("/auth/org/login", payload);

  static listOrgRoles = (params) => https.get("/orgRoles", { params });
  static downloadEmployeeImportFile = (path) => https.get(path, { responseType: "blob" });
  static downloadImportFile = (path) => https.get(path, { responseType: "blob" });
  static getPermissionsCatalog = () => https.get("/orgRoles/permissions");
  static createOrgRole = (payload) => https.post("/orgRoles", payload);
  static updateOrgRole = (id, payload) => https.patch(`/orgRoles/${id}`, payload);
  static deleteOrgRole = (id) => https.delete(`/orgRoles/${id}`);

  static listDepartments = (params) =>
    https.get("/orgStructure/departments", { params });
  static createDepartment = (payload) =>
    https.post("/orgStructure/departments", payload);
  static updateDepartment = (id, payload) =>
    https.patch(`/orgStructure/departments/${id}`, payload);
  static deleteDepartment = (id) =>
    https.delete(`/orgStructure/departments/${id}`);

  static listBranches = (params) =>
    https.get("/orgStructure/branches", { params });
  static getMyBranches = () => https.get("/orgStructure/branches/me");
  static createBranch = (payload) =>
    https.post("/orgStructure/branches", payload);
  static updateBranch = (id, payload) =>
    https.patch(`/orgStructure/branches/${id}`, payload);
  static deleteBranch = (id) => https.delete(`/orgStructure/branches/${id}`);

  /** Platform SaaS operator console */
  static loginAsPlatformAdmin = (payload) =>
    https.post("/auth/platform/login", payload);

  static forgotPassword = (payload) =>
    https.post("/auth/forgot-password", payload);
  static resetPassword = (payload) =>
    https.post("/auth/reset-password", payload);
  static changePassword = (payload) =>
    https.post("/auth/change-password", payload);

  static getSession = () => https.get("/auth/me");
  static getOrgBySlug = (slug) =>
    https.get(`/auth/org/${encodeURIComponent(slug)}`);

  static downloadFile = ({ type, filename }) =>
    https.get(`/uploads/${type}/${filename}`, {
      responseType: "blob",
    });
}

export default Services;
