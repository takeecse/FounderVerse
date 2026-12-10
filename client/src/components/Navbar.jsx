import { useCallback, useEffect, useState } from "react";
import {
  Link,
  NavLink,
  useNavigate,
} from "react-router-dom";
import {
  FaArrowRightFromBracket,
  FaBars,
  FaBell,
  FaComments,
  FaRocket,
  FaUser,
  FaUserGroup,
} from "react-icons/fa6";
import { clearSession, isAuthenticated } from "../utils/session";
import { getProfile } from "../api/userApi";
import { getConversations } from "../api/chatApi";
import { getNotifications } from "../api/notificationApi";
import { getAdminOverview } from "../api/adminApi";
import { getCurrentUserId } from "../utils/session";
import {
  playNotificationSound,
  unlockNotificationSound,
} from "../utils/notificationSound";
import socket, {
  connectSocket,
  disconnectSocket,
} from "../socket";

const publicLinks = [
  { to: "/startups", label: "Startups" },
  { to: "/founders", label: "Members" },
];

const privateLinks = [
  { to: "/dashboard", label: "Dashboard" },
  { to: "/requests", label: "Requests" },
];

function Navbar() {
  const navigate = useNavigate();
  const [firebaseUser, setFirebaseUser] =
    useState(null);
  const [profile, setProfile] = useState(null);
  const [unreadChats, setUnreadChats] = useState(0);
  const [unreadNotifications, setUnreadNotifications] =
    useState(0);
  const [unreadAdminTasks, setUnreadAdminTasks] = useState(0);
  const [loggedIn, setLoggedIn] = useState(
    isAuthenticated()
  );
  const [open, setOpen] = useState(false);

  const loadPrivateNavData = useCallback(async () => {
    if (!isAuthenticated()) {
      setProfile(null);
      setUnreadChats(0);
      setUnreadNotifications(0);
      setUnreadAdminTasks(0);
      return;
    }

    try {
      const [
        profileRes,
        conversationsRes,
        notificationsRes,
      ] =
        await Promise.all([
          getProfile(),
          getConversations(),
          getNotifications(),
        ]);

      setProfile(profileRes.data);
      let mutedChatIds = [];
      try { mutedChatIds = JSON.parse(localStorage.getItem("mutedChats") || "[]"); } catch { mutedChatIds = []; }
      setUnreadChats(
        conversationsRes.data.reduce(
          (total, item) => total + (mutedChatIds.includes(item._id) ? 0 : (item.unreadCount || 0)),
          0
        )
      );
      setUnreadNotifications(
        notificationsRes.data.filter(
          (item) => !item.isRead
        ).length
      );
      if (profileRes.data.isAdmin || profileRes.data.isSystem) {
        const adminOverview = await getAdminOverview();
        setUnreadAdminTasks(adminOverview.data.adminInboxCount || 0);
      } else {
        setUnreadAdminTasks(0);
      }
    } catch (error) {
      console.error(error);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    let unsubscribe = () => {};
    let idleId;
    let timeoutId;

    const attachFirebaseListener = async () => {
      try {
        const [{ onAuthStateChanged }, { auth }] = await Promise.all([
          import("firebase/auth"),
          import("../firebase"),
        ]);
        if (!mounted) return;
        unsubscribe = onAuthStateChanged(auth, (user) => {
          setFirebaseUser(user);
          setLoggedIn(isAuthenticated());
          loadPrivateNavData();
        });
      } catch (error) {
        console.error("Could not initialize Firebase navigation state:", error);
      }
    };

    if (typeof window.requestIdleCallback === "function") {
      idleId = window.requestIdleCallback(attachFirebaseListener, { timeout: 1800 });
    } else {
      timeoutId = window.setTimeout(attachFirebaseListener, 900);
    }

    const syncSession = () => {
      setLoggedIn(isAuthenticated());
      loadPrivateNavData();
    };

    window.addEventListener(
      "storage",
      syncSession
    );
    window.addEventListener(
      "founderverse:profile-updated",
      loadPrivateNavData
    );
    window.addEventListener(
      "founderverse:chat-updated",
      loadPrivateNavData
    );
    window.addEventListener(
      "founderverse:notifications-read",
      loadPrivateNavData
    );
    window.addEventListener("founderverse:admin-updated", loadPrivateNavData);

    return () => {
      mounted = false;
      if (idleId !== undefined && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleId);
      }
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      unsubscribe();
      window.removeEventListener(
        "storage",
        syncSession
      );
      window.removeEventListener(
        "founderverse:profile-updated",
        loadPrivateNavData
      );
      window.removeEventListener(
        "founderverse:chat-updated",
        loadPrivateNavData
      );
      window.removeEventListener(
        "founderverse:notifications-read",
        loadPrivateNavData
      );
      window.removeEventListener("founderverse:admin-updated", loadPrivateNavData);
    };
  }, [loadPrivateNavData]);

  useEffect(() => {
    if (!loggedIn) return undefined;

    connectSocket();
    const currentUserId = getCurrentUserId();

    const handleIncomingMessage = (message) => {
      if (message?.receiver === currentUserId && message?.sender !== currentUserId) {
        let mutedChatIds = [];
        try { mutedChatIds = JSON.parse(localStorage.getItem("mutedChats") || "[]"); } catch { /* Ignore invalid stored data. */ }
        if (!mutedChatIds.includes(message.sender)) playNotificationSound();
      }
      refreshBadges();
    };

    const handleGroupMessage = (message) => {
      const senderId = typeof message?.sender === "string" ? message.sender : message?.sender?._id;
      if (senderId && senderId !== currentUserId) playNotificationSound();
    };

    const refreshBadges = () => {
      connectSocket();
      loadPrivateNavData();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        refreshBadges();
      }
    };

    const handleNewNotification = (notification) => {
      playNotificationSound();
      loadPrivateNavData();
      const notificationText = `${notification?.title || ""} ${notification?.message || ""}`;
      if (/verification|verified badge/i.test(notificationText)) {
        window.dispatchEvent(new Event("founderverse:verification-updated"));
      }
    };

    const handleNotificationsRead = () => {
      setUnreadNotifications(0);
    };

    const handleAdminInboxUpdate = () => loadPrivateNavData();

    socket.on("receive_message", handleIncomingMessage);
    socket.on("group_message", handleGroupMessage);
    socket.on("messages_read", refreshBadges);
    socket.on("connect", refreshBadges);
    socket.on(
      "notification:new",
      handleNewNotification
    );
    socket.on(
      "notifications:read-all",
      handleNotificationsRead
    );
    socket.on("admin:inbox-updated", handleAdminInboxUpdate);
    socket.on("user:block-updated", refreshBadges);
    window.addEventListener("focus", refreshBadges);
    window.addEventListener("online", connectSocket);
    document.addEventListener(
      "visibilitychange",
      handleVisibilityChange
    );
    window.addEventListener("pointerdown", unlockNotificationSound, { once: true });
    window.addEventListener("keydown", unlockNotificationSound, { once: true });

    return () => {
      socket.off("receive_message", handleIncomingMessage);
      socket.off("group_message", handleGroupMessage);
      socket.off("messages_read", refreshBadges);
      socket.off("connect", refreshBadges);
      socket.off(
        "notification:new",
        handleNewNotification
      );
      socket.off(
        "notifications:read-all",
        handleNotificationsRead
      );
      socket.off("admin:inbox-updated", handleAdminInboxUpdate);
      socket.off("user:block-updated", refreshBadges);
      window.removeEventListener("focus", refreshBadges);
      window.removeEventListener("online", connectSocket);
      document.removeEventListener(
        "visibilitychange",
        handleVisibilityChange
      );
      window.removeEventListener("pointerdown", unlockNotificationSound);
      window.removeEventListener("keydown", unlockNotificationSound);
    };
  }, [loggedIn, loadPrivateNavData]);

  const closeMenu = () => setOpen(false);

  const handleLogout = async () => {
    try {
      const [{ signOut }, { auth }] = await Promise.all([
        import("firebase/auth"),
        import("../firebase"),
      ]);
      await signOut(auth);
    } catch {
      // The app session is cleared below even if Firebase is unavailable.
    }
    clearSession();
    disconnectSocket();
    setLoggedIn(false);
    setProfile(null);
    setUnreadChats(0);
    setUnreadNotifications(0);
    setUnreadAdminTasks(0);
    closeMenu();
    navigate("/");
  };

  const navClass = ({ isActive }) =>
    `inline-flex items-center gap-2 whitespace-nowrap rounded-full px-3 py-2 text-sm font-bold transition ${isActive
      ? "bg-white/10 text-cyan-200"
      : "text-slate-300 hover:bg-white/10 hover:text-white"
    }`;

  const authLinks = loggedIn
    ? privateLinks
    : [];
  const totalUnread =
    unreadChats + unreadNotifications;
  const badgeLabel = (count) =>
    count > 99 ? "99+" : count;

  return (
    <nav className="site-nav sticky top-0 z-50 px-4 py-4">
      <div className="glass-panel mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3">
        <Link
          to="/"
          onClick={closeMenu}
          className="site-brand flex shrink-0 items-center gap-3"
        >
          <span className="grid h-10 w-10 place-items-center rounded-lg border border-cyan-300/30 bg-cyan-300/10 text-cyan-200 shadow-lg shadow-cyan-950/40">
            <FaRocket />
          </span>
          <span className="site-brand-name text-xl font-black tracking-normal">
            Founder<span className="text-gradient">Verse</span>
          </span>
        </Link>

        <div className="site-nav-links hidden items-center gap-1 2xl:flex">
          <NavLink to="/" className={navClass}>
            Home
          </NavLink>
          {[...publicLinks, ...authLinks].map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              className={navClass}
            >
              {link.label}
            </NavLink>
          ))}
        </div>

        <div className="site-nav-actions hidden shrink-0 items-center gap-2 2xl:flex">
          {loggedIn ? (
            <>
              <div
                id="desktop-account-navigation"
                className={`flex shrink-0 items-center gap-2 transition-all duration-200 ease-out ${open
                  ? "max-w-0 overflow-hidden opacity-0"
                  : "max-w-[1100px] opacity-100"
                  }`}
              >
                <Link
                  to="/chat"
                  className="nav-action-with-badge btn btn-secondary relative shrink-0 whitespace-nowrap pr-8"
                  title="Chat"
                >
                  <FaComments />
                  Chat
                  {unreadChats > 0 && (
                    <span className="nav-badge">
                      {badgeLabel(unreadChats)}
                    </span>
                  )}
                </Link>
                <Link
                  to="/groups"
                  className="btn btn-secondary relative shrink-0 whitespace-nowrap"
                  title="Group Chats"
                >
                  <FaUserGroup />
                  Groups
                </Link>
                <Link
                  to="/notifications"
                  className="nav-action-with-badge btn btn-secondary icon-btn relative shrink-0"
                  title="Notifications"
                >
                  <FaBell />
                  {unreadNotifications > 0 && (
                    <span className="nav-badge">
                      {badgeLabel(unreadNotifications)}
                    </span>
                  )}
                </Link>

                {profile?.isAdmin && (
                  <Link
                    to="/admin"
                    className="nav-action-with-badge btn btn-secondary relative shrink-0 whitespace-nowrap pr-8"
                  >
                    Admin
                    {unreadAdminTasks > 0 && <span className="nav-badge">{badgeLabel(unreadAdminTasks)}</span>}
                  </Link>
                )}
                {profile?.isSystem && (
                  <Link
                    to="/system"
                    className="btn btn-secondary shrink-0 whitespace-nowrap"
                  >
                    System
                  </Link>
                )}
                <Link
                  to="/profile"
                  className="btn btn-secondary shrink-0 whitespace-nowrap"
                >
                  {profile?.photoURL || firebaseUser?.photoURL ? (
                    <img
                      src={
                        profile?.photoURL ||
                        firebaseUser.photoURL
                      }
                      alt={
                        profile?.name ||
                        firebaseUser.displayName ||
                        "Profile"
                      }
                      className="h-7 w-7 rounded-md object-cover"
                    />
                  ) : (
                    <FaUser />
                  )}
                  Profile
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="btn btn-secondary icon-btn shrink-0"
                  title="Log out"
                >
                  <FaArrowRightFromBracket />
                </button>
              </div>
              <button
                type="button"
                onClick={() => setOpen((value) => !value)}
                className="btn btn-secondary icon-btn relative shrink-0"
                title="Toggle account navigation"
                aria-expanded={!open}
                aria-controls="desktop-account-navigation"
              >
                <FaBars />
                {open && totalUnread > 0 && (
                  <span className="nav-badge">
                    {badgeLabel(totalUnread)}
                  </span>
                )}
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="btn btn-secondary"
              >
                Login
              </Link>
              <Link
                to="/register"
                className="btn btn-primary"
              >
                Join Now
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="nav-toggle nav-toggle-mobile relative shrink-0 2xl:hidden"
          title="Toggle navigation"
          aria-expanded={open}
          aria-controls="mobile-navigation"
        >
          <FaBars />
          {totalUnread > 0 && (
            <span className="nav-badge">
              {badgeLabel(totalUnread)}
            </span>
          )}
        </button>
      </div>

      <div
        id="mobile-navigation"
        className={`glass-panel mx-auto flex max-w-7xl flex-col gap-2 overflow-hidden p-3 transition-all duration-200 ease-out 2xl:hidden ${open
          ? "mt-3 max-h-[720px] opacity-100"
          : "max-h-0 border-transparent py-0 opacity-0"
          }`}
      >
        <NavLink
          to="/"
          onClick={closeMenu}
          className={navClass}
        >
          Home
        </NavLink>
        {[...publicLinks, ...authLinks].map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            onClick={closeMenu}
            className={navClass}
          >
            {link.label}
          </NavLink>
        ))}
        {loggedIn ? (
          <>
            <NavLink
              to="/chat"
              onClick={closeMenu}
              className={navClass}
            >
              Chat
              {unreadChats > 0 && (
                <span className="nav-inline-badge ml-2">
                  {badgeLabel(unreadChats)}
                </span>
              )}
            </NavLink>
            <NavLink
              to="/groups"
              onClick={closeMenu}
              className={navClass}
            >
              Group Chats
            </NavLink>
            <NavLink
              to="/profile"
              onClick={closeMenu}
              className={navClass}
            >
              Profile
            </NavLink>

            {profile?.isAdmin && (
              <NavLink
                to="/admin"
                onClick={closeMenu}
                className={navClass}
              >
                Admin
                {unreadAdminTasks > 0 && <span className="nav-inline-badge ml-2">{badgeLabel(unreadAdminTasks)}</span>}
              </NavLink>
            )}
            {profile?.isSystem && (
              <NavLink
                to="/system"
                onClick={closeMenu}
                className={navClass}
              >
                System Console
              </NavLink>
            )}
            <NavLink
              to="/notifications"
              onClick={closeMenu}
              className={navClass}
            >
              Notifications
              {unreadNotifications > 0 && (
                <span className="nav-inline-badge ml-2">
                  {badgeLabel(unreadNotifications)}
                </span>
              )}
            </NavLink>
            <button
              type="button"
              onClick={handleLogout}
              className="btn btn-secondary"
            >
              <FaArrowRightFromBracket />
              Log out
            </button>
          </>
        ) : (
          <div className="grid gap-2">
            <Link
              to="/login"
              onClick={closeMenu}
              className="btn btn-secondary"
            >
              Login
            </Link>
            <Link
              to="/register"
              onClick={closeMenu}
              className="btn btn-primary"
            >
              Join Now
            </Link>
          </div>
        )}
      </div>
    </nav>
  );
}

export default Navbar;
