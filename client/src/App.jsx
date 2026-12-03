import { lazy, Suspense, useEffect, useState } from "react";
import {
  BrowserRouter,
  Navigate,
  Routes,
  Route,
  useLocation,
} from "react-router-dom";
import { isLowPerformanceDevice } from "./utils/performance";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const SystemDashboard = lazy(() => import("./pages/SystemDashboard"));
const Home = lazy(() => import("./pages/Home"));
const Login = lazy(() => import("./pages/Login"));
const Register = lazy(() => import("./pages/Register"));
const Profile = lazy(() => import("./pages/Profile"));
const EditProfile = lazy(() => import("./pages/EditProfile"));
const CreateStartup = lazy(() => import("./pages/CreateStartup"));
const Startups = lazy(() => import("./pages/Startups"));
const MyStartups = lazy(() => import("./pages/MyStartups"));
const StartupDetails = lazy(() => import("./pages/StartupDetails"));
const Founders = lazy(() => import("./pages/Founders"));
const FounderDetails = lazy(() => import("./pages/FounderDetails"));
const Requests = lazy(() => import("./pages/Requests"));
const SentRequests = lazy(() => import("./pages/SentRequests"));
const EditStartup = lazy(() => import("./pages/EditStartup"));
const Notifications = lazy(() => import("./pages/Notifications"));
const Verification = lazy(() => import("./pages/Verification"));
const StartupVerification = lazy(() => import("./pages/StartupVerification"));
const Chat = lazy(() => import("./pages/Chat"));
const Groups = lazy(() => import("./pages/Groups"));
const Connections = lazy(() => import("./pages/Connections"));
const SharedPost = lazy(() => import("./pages/SharedPost"));
import Navbar from "./components/Navbar";
import OnboardingGate from "./components/OnboardingGate";
import RequireAuth from "./components/RequireAuth";

const privatePage = (page) => (
  <RequireAuth>{page}</RequireAuth>
);

function AppLayout() {
  const location = useLocation();
  const [lowPerformance, setLowPerformance] = useState(false);
  const isProfileCompletion =
    location.pathname === "/complete-profile";

  useEffect(() => {
    const shouldReduceEffects = isLowPerformanceDevice();
    setLowPerformance(shouldReduceEffects);
    document.documentElement.classList.toggle("low-performance-mode", shouldReduceEffects);
    return () => document.documentElement.classList.remove("low-performance-mode");
  }, []);

  return (
    <div
      className={`app-shell ${lowPerformance ? "low-performance-mode" : ""} ${
        isProfileCompletion ? "onboarding-mode" : ""
      }`}
    >
      {!isProfileCompletion && <Navbar />}
      <main>
        <OnboardingGate>
          <Suspense fallback={<div className="page-shell grid min-h-[55vh] place-items-center text-sm font-bold text-slate-400">Loading FounderVerse…</div>}>
            <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/posts/:postId" element={<SharedPost />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route
              path="/dashboard"
              element={privatePage(<Dashboard />)}
            />
            <Route
              path="/admin"
              element={privatePage(<AdminDashboard />)}
            />
            <Route
              path="/system"
              element={privatePage(<SystemDashboard />)}
            />
            <Route
              path="/profile"
              element={privatePage(<Profile />)}
            />
            <Route
              path="/edit-profile"
              element={privatePage(<EditProfile />)}
            />
            <Route
              path="/complete-profile"
              element={privatePage(<EditProfile />)}
            />
            <Route
              path="/create-startup"
              element={privatePage(<CreateStartup />)}
            />
            <Route path="/startups" element={<Startups />} />
            <Route
              path="/my-startups"
              element={privatePage(<MyStartups />)}
            />
            <Route
              path="/startups/:id"
              element={<StartupDetails />}
            />
            <Route path="/founders" element={<Founders />} />
            <Route
              path="/founders/:id"
              element={<FounderDetails />}
            />
            <Route
              path="/requests"
              element={privatePage(<Requests />)}
            />
            <Route
              path="/sent-requests"
              element={privatePage(<SentRequests />)}
            />
            <Route
              path="/edit-startup/:id"
              element={privatePage(<EditStartup />)}
            />
            <Route
              path="/connections"
              element={privatePage(<Connections />)}
            />
            <Route
              path="/notifications"
              element={privatePage(<Notifications />)}
            />
            <Route
              path="/verification"
              element={privatePage(<Navigate to="/verification/profile" replace />)}
            />
            <Route
              path="/verification/profile"
              element={privatePage(<Verification />)}
            />
            <Route
              path="/verification/startup"
              element={privatePage(<StartupVerification />)}
            />
            <Route
              path="/chat"
              element={privatePage(<Chat />)}
            />
            <Route
              path="/chat/:userId"
              element={privatePage(<Chat />)}
            />
            <Route
              path="/groups"
              element={privatePage(<Groups />)}
            />
            <Route
              path="/groups/:groupId"
              element={privatePage(<Groups />)}
            />
            </Routes>
          </Suspense>
        </OnboardingGate>
      </main>
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AppLayout />
    </BrowserRouter>
  );
}

export default App;
