"use strict";
function canEngineer(p){
 if(!p)return false;
 if(["engineer","dev"].includes(p.role))return true;
 return p.role==="employee"&&Array.isArray(p.roles)&&p.roles.includes("employee")&&p.roles.every(r=>["employee","engineer","admin"].includes(r))&&p.roles.includes("engineer");
}
module.exports={canEngineer};
