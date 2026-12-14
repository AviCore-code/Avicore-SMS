import { Navigate,Route,Routes } from "react-router-dom";
import ProtectedRoute from "./auth/ProtectedRoute.jsx"; import RoleRoute from "./auth/RoleRoute.jsx"; import MainLayout from "./components/MainLayout.jsx";
import Login from "./pages/Login.jsx"; import About from "./pages/About.jsx"; import Dashboard from "./pages/Dashboard.jsx"; import NewReport from "./pages/NewReport.jsx"; import ReportList from "./pages/ReportList.jsx"; import ReportDetail from "./pages/ReportDetail.jsx"; import ReviewQueue from "./pages/ReviewQueue.jsx"; import Investigation from "./pages/Investigation.jsx"; import Capa from "./pages/Capa.jsx"; import Notifications from "./pages/Notifications.jsx"; import Users from "./pages/Users.jsx"; import AuditLog from "./pages/AuditLog.jsx"; import Settings from "./pages/Settings.jsx";
import HazardLog from "./pages/HazardLog.jsx";
import QualityModule from "./pages/QualityModule.jsx";
import RiskAssessment from "./pages/RiskAssessment.jsx";
import MocModule from "./pages/MocModule.jsx";
import BowTie from "./pages/BowTie.jsx";
import LosaObservations from "./pages/LosaObservations.jsx";
import Documents from "./pages/Documents.jsx";
// Modules not currently in use by UOA are disabled here (routes removed, pages kept on
// disk for later reactivation): ModuleWorkspace
// (training / knowledge / published).
import { ROUTE_ROLES } from "./domain/accessControl.js";

export default function App(){return <Routes>
 <Route path="/" element={<Login/>}/>
 <Route element={<ProtectedRoute/>}><Route element={<MainLayout/>}>
  <Route path="/dashboard" element={<Dashboard/>}/><Route path="/about" element={<About/>}/>
  <Route element={<RoleRoute roles={ROUTE_ROLES.hazardLog}/>}><Route path="/hazard-log" element={<HazardLog/>}/></Route>
  <Route element={<RoleRoute roles={ROUTE_ROLES.quality}/>}><Route path="/quality" element={<QualityModule/>}/></Route>
  <Route element={<RoleRoute roles={ROUTE_ROLES.riskAssessment}/>}><Route path="/risk-assessment" element={<RiskAssessment/>}/></Route>
  <Route element={<RoleRoute roles={ROUTE_ROLES.moc}/>}><Route path="/moc" element={<MocModule/>}/></Route>
  <Route element={<RoleRoute roles={ROUTE_ROLES.documents}/>}><Route path="/documents" element={<Documents/>}/></Route>
  <Route element={<RoleRoute roles={ROUTE_ROLES.bowtie}/>}><Route path="/bowtie" element={<BowTie/>}/></Route>
  <Route element={<RoleRoute roles={ROUTE_ROLES.losa}/>}><Route path="/losa" element={<LosaObservations/>}/></Route>
  <Route element={<RoleRoute roles={ROUTE_ROLES.createReport}/>}><Route path="/report/new" element={<NewReport/>}/></Route>
  <Route element={<RoleRoute roles={ROUTE_ROLES.reports}/>}><Route path="/reports" element={<ReportList/>}/><Route path="/reports/:id" element={<ReportDetail/>}/></Route>
  <Route element={<RoleRoute roles={ROUTE_ROLES.review}/>}><Route path="/review" element={<ReviewQueue/>}/></Route>
  <Route element={<RoleRoute roles={ROUTE_ROLES.investigation}/>}><Route path="/investigation" element={<Investigation/>}/></Route>
  <Route element={<RoleRoute roles={ROUTE_ROLES.capa}/>}><Route path="/capa" element={<Capa/>}/></Route>
  <Route element={<RoleRoute roles={ROUTE_ROLES.notifications}/>}><Route path="/notifications" element={<Notifications/>}/></Route>
  <Route element={<RoleRoute roles={ROUTE_ROLES.administration}/>}><Route path="/users" element={<Users/>}/><Route path="/audit-log" element={<AuditLog/>}/><Route path="/settings" element={<Settings/>}/></Route>
 </Route></Route><Route path="*" element={<Navigate to="/dashboard" replace/>}/>
</Routes>}
