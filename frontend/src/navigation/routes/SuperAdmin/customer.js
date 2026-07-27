import { lazy } from "react";

import Constants from "@constants";

import { P } from "@helpers/permissions";



const superAdminCustomerRoutes = [

  {

    path: "/super-admin/customers",

    component: lazy(() => import("@views/SuperAdmin/Customers")),

    protected: true,

    role: Constants.Role.ORG_ADMIN,

    permissionKey: P.CONTACTS_READ,

  },

  {

    path: "/super-admin/customers/create",

    component: lazy(() => import("@views/SuperAdmin/Customers/CreateCustomer")),

    protected: true,

    role: Constants.Role.ORG_ADMIN,

    permissionKey: P.CONTACTS_WRITE,

  },

  {

    path: "/super-admin/customers/edit/:id",

    component: lazy(() => import("@views/SuperAdmin/Customers/EditCustomer")),

    protected: true,

    role: Constants.Role.ORG_ADMIN,

    permissionKey: P.CONTACTS_WRITE,

  },

  {

    path: "/super-admin/customers/:id",

    component: lazy(() => import("@views/SuperAdmin/Customers/CustomerDetails")),

    protected: true,

    role: Constants.Role.ORG_ADMIN,

    permissionKey: P.CONTACTS_READ,

  },

];



export default superAdminCustomerRoutes;

