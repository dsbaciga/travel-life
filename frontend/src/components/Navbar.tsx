import { useState, useEffect, useRef, memo } from "react";
import { useIsDarkMode, useToggleTheme } from "../store/themeStore";
import { Link, useLocation, useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { useUser, useLogout } from "../store/authStore";
import { useClearPosition } from "../store/scrollStore";
import GlobalSearch from "./GlobalSearch";
import CaptureSheet from "./CaptureSheet";
import BrandLogo from "./BrandLogo";
import Icon from "./ui/Icon";
import pdfImportService from "../services/pdfImport.service";
import savedLinkService from "../services/savedLink.service";
import { usePdfImportTrackerStore } from "../store/pdfImportTrackerStore";

/** A destination in the primary navigation, rendered in both the desktop bar and the mobile menu. */
interface NavLinkEntry {
  path: string;
  label: string;
  /** Runs before navigating, e.g. clearing a page's saved scroll position. */
  onClick?: () => void;
  /** Optional count pill, e.g. unassigned saved links. Hidden when 0. */
  badge?: number;
  /** Shows a small spinner: something here is in progress (a booking being read). */
  busy?: boolean;
  /** Extra path prefixes that also mark this item active. */
  alsoActiveFor?: string[];
  /** Destinations grouped under this item: a dropdown on desktop, an indented list in the drawer. */
  children?: NavLinkEntry[];
  /** Optional section heading shown above this item inside a dropdown. */
  section?: string;
}

interface NavLinkProps extends NavLinkEntry {
  mobile?: boolean;
  isActive: boolean;
  onCloseMobileMenu?: () => void;
}

// Hoisted outside Navbar to maintain stable component identity across renders
function NavLink({
  path,
  label,
  mobile = false,
  onClick,
  isActive,
  onCloseMobileMenu,
  badge,
  busy,
}: NavLinkProps) {
  return (
    <Link
      to={path}
      className={`${
        mobile ? "block w-full px-4 py-2.5 text-base" : "px-4 py-2.5"
      } rounded-lg font-body font-medium relative group transition-colors ${
        isActive
          ? "text-primary-600 dark:text-gold bg-primary-50 dark:bg-navy-800"
          : "text-slate dark:text-warm-gray hover:text-primary-600 dark:hover:text-white hover:bg-primary-50/50 dark:hover:bg-navy-800/50"
      }`}
      aria-current={isActive ? "page" : undefined}
      onClick={() => {
        onClick?.();
        if (mobile) onCloseMobileMenu?.();
      }}
    >
      <span className="relative z-10">
        {label}
        {badge !== undefined && badge > 0 && (
          <span
            className="ml-1.5 inline-flex items-center justify-center min-w-[1.25rem] h-5 px-1.5 text-[10px] font-semibold rounded-full bg-primary-600 dark:bg-gold text-white dark:text-navy-900"
            aria-label={`${badge} waiting`}
          >
            {badge > 99 ? "99+" : badge}
          </span>
        )}
        {busy && (
          <span
            data-testid="nav-busy"
            className="ml-1.5 inline-block align-[-2px] w-3 h-3 rounded-full border-2 border-primary-600 dark:border-gold border-t-transparent animate-spin motion-reduce:animate-none"
            role="img"
            aria-label="Reading a booking"
          />
        )}
      </span>
      {!mobile && (
        <div
          className={`absolute inset-x-2 bottom-1 h-0.5 bg-gradient-to-r from-primary-500 to-accent-400 dark:from-gold dark:to-accent-400 transition-transform origin-left ${
            isActive ? "scale-x-100" : "scale-x-0 group-hover:scale-x-100"
          }`}
        />
      )}
    </Link>
  );
}

const Navbar = memo(function Navbar() {
  const isDarkMode = useIsDarkMode();
  const toggleTheme = useToggleTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const user = useUser();
  const logout = useLogout();
  const clearPosition = useClearPosition();
  const [showDropdown, setShowDropdown] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [showCapture, setShowCapture] = useState(false);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const groupRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const mobileMenuRef = useRef<HTMLDivElement>(null);

  const { data: pendingCountData } = useQuery({
    queryKey: ['pendingCount'],
    queryFn: () => pdfImportService.getPendingCount(),
    refetchInterval: 60_000,
    enabled: !!user,
  });
  const pendingCount = pendingCountData?.count ?? 0;

  const { data: savedLinksInboxData } = useQuery({
    queryKey: ['savedLinksInboxCount'],
    queryFn: () => savedLinkService.getInboxCount(),
    refetchInterval: 60_000,
    enabled: !!user,
  });
  const savedLinksInboxCount = savedLinksInboxData?.count ?? 0;
  // Imports (PDFs, photos, pasted text) still being read: the Inbox shows a spinner instead of a banner.
  const readingPdfs = usePdfImportTrackerStore((state) => state.tracked.length);

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const isActivePath = (path: string) => {
    return location.pathname.startsWith(path);
  };

  /** Active for its own path, any extra prefixes, or any of its children. */
  const isEntryActive = (entry: NavLinkEntry): boolean =>
    isActivePath(entry.path) ||
    (entry.alsoActiveFor?.some(isActivePath) ?? false) ||
    (entry.children?.some(isEntryActive) ?? false);

  const closeMobileMenu = () => setShowMobileMenu(false);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        event.target instanceof Node &&
        !dropdownRef.current.contains(event.target)
      ) {
        setShowDropdown(false);
      }
      if (
        groupRef.current &&
        event.target instanceof Node &&
        !groupRef.current.contains(event.target)
      ) {
        setOpenGroup(null);
      }
      if (
        mobileMenuRef.current &&
        event.target instanceof Node &&
        !mobileMenuRef.current.contains(event.target)
      ) {
        setShowMobileMenu(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Close mobile menu on route change
  useEffect(() => {
    setShowMobileMenu(false);
    setShowSearch(false);
    setOpenGroup(null);
  }, [location.pathname]);

  // Prevent scroll when mobile menu is open
  useEffect(() => {
    if (showMobileMenu || showSearch) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [showMobileMenu, showSearch]);

  if (!user) return null;

  const dropdownExpanded: "true" | "false" = showDropdown ? "true" : "false";
  const mobileMenuExpanded: "true" | "false" = showMobileMenu
    ? "true"
    : "false";

  // Four destinations. Every route that used to have its own top-level link
  // still exists; everything that is a collection or a look back sits under
  // Library.
  const navLinks: NavLinkEntry[] = [
    { path: "/dashboard", label: "Home" },
    {
      path: "/trips",
      label: "Trips",
      onClick: () => clearPosition('trips-page'),
    },
    {
      path: "/library",
      label: "Library",
      children: [
        { path: "/places-visited", label: "Places", section: "Atlas" },
        { path: "/albums", label: "Albums", section: "Atlas" },
        { path: "/food-log", label: "Food log", section: "Atlas" },
        { path: "/travel-stats", label: "Travel stats", section: "Atlas" },
        { path: "/year-in-review", label: "Year in review", section: "Atlas" },
        { path: "/checklists", label: "Checklists", section: "Toolkit" },
        { path: "/companions", label: "Companions", section: "Toolkit" },
        { path: "/trip-calendar", label: "Trip calendar", section: "Toolkit" },
        { path: "/trip-series", label: "Trip series", section: "Toolkit" },
      ],
    },
    // Saved links waiting to be filed plus parsed bookings waiting for review.
    { path: "/inbox", label: "Inbox", badge: savedLinksInboxCount + pendingCount, busy: readingPdfs > 0 },
  ];

  return (
    <>
    <nav className="bg-white/95 dark:bg-navy-900/95 backdrop-blur-md shadow-sm border-b border-primary-500/10 dark:border-navy-700 fixed top-0 left-0 right-0 z-40">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6">
        <div className="flex justify-between items-center h-16 sm:h-20">
          {/* Logo / Brand */}
          <Link to="/dashboard" className="flex items-center flex-none">
            <BrandLogo className="h-8 sm:h-10" />
          </Link>

          {/* Desktop Navigation Links */}
          <div className="hidden lg:flex items-center space-x-1 ml-8">
            {navLinks.map((link) => {
              if (!link.children) {
                return (
                  <NavLink key={link.path} path={link.path} label={link.label} onClick={link.onClick} isActive={isEntryActive(link)} badge={link.badge} busy={link.busy} />
                );
              }
              const groupActive = isEntryActive(link);
              const groupOpen = openGroup === link.path;
              return (
                <div key={link.path} className="relative z-50" ref={groupRef}>
                  <button
                    type="button"
                    onClick={() => setOpenGroup(groupOpen ? null : link.path)}
                    aria-haspopup="true"
                    aria-expanded={groupOpen}
                    className={`px-4 py-2.5 rounded-lg font-body font-medium relative group transition-colors flex items-center gap-1.5 ${
                      groupActive
                        ? "text-primary-600 dark:text-gold bg-primary-50 dark:bg-navy-800"
                        : "text-slate dark:text-warm-gray hover:text-primary-600 dark:hover:text-white hover:bg-primary-50/50 dark:hover:bg-navy-800/50"
                    }`}
                  >
                    {link.label}
                    <Icon name="expand" size={16} className={`transition-transform ${groupOpen ? "rotate-180" : ""}`} />
                    <div
                      className={`absolute inset-x-2 bottom-1 h-0.5 bg-gradient-to-r from-primary-500 to-accent-400 dark:from-gold dark:to-accent-400 transition-transform origin-left ${
                        groupActive ? "scale-x-100" : "scale-x-0 group-hover:scale-x-100"
                      }`}
                    />
                  </button>
                  {groupOpen && (
                    <div className="absolute left-0 mt-2 w-56 bg-white dark:bg-navy-800 rounded-xl shadow-xl py-2 border border-primary-500/10 dark:border-navy-700">
                      {link.children.map((child, idx) => {
                        const childActive = isEntryActive(child);
                        const prevSection = idx > 0 ? link.children?.[idx - 1]?.section : undefined;
                        const showSection = child.section && child.section !== prevSection;
                        return (
                          <div key={child.path}>
                            {showSection && (
                              <div
                                className={`${
                                  idx > 0 ? "mt-1.5 pt-2 border-t border-primary-500/10 dark:border-navy-700" : ""
                                } px-4 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate/80 dark:text-dusk-400`}
                              >
                                {child.section}
                              </div>
                            )}
                            <Link
                              to={child.path}
                              aria-current={childActive ? "page" : undefined}
                              onClick={() => setOpenGroup(null)}
                              className={`block px-4 py-2 text-sm font-body transition-colors ${
                                childActive
                                  ? "text-primary-600 dark:text-gold bg-primary-50 dark:bg-navy-700"
                                  : "text-slate dark:text-warm-gray hover:bg-primary-50 dark:hover:bg-navy-700 hover:text-primary-600 dark:hover:text-white"
                              }`}
                            >
                              {child.label}
                            </Link>
                          </div>
                        );
                      })}
                      <div className="my-1 border-t border-primary-500/10 dark:border-navy-700" />
                      <Link
                        to={link.path}
                        onClick={() => setOpenGroup(null)}
                        className="block px-4 py-2 text-sm font-body text-slate dark:text-warm-gray/70 hover:bg-primary-50 dark:hover:bg-navy-700 hover:text-primary-600 dark:hover:text-white transition-colors"
                      >
                        All of {link.label}
                      </Link>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Global Search */}
          <div className="hidden md:block flex-1 max-w-md mx-4">
            <GlobalSearch compact />
          </div>

          {/* Right Side: Quick Log + User Menu + Mobile Toggle */}
          <div className="flex items-center space-x-2">
            {/* Log: opens the capture sheet. On phones the bottom bar has the same Log button. */}
            <button
              type="button"
              onClick={() => setShowCapture(true)}
              aria-haspopup="dialog"
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] text-sm font-body font-semibold rounded-lg text-primary-700 dark:text-gold bg-primary-50 dark:bg-navy-800 hover:bg-primary-100 dark:hover:bg-navy-700 transition-colors"
            >
              <Icon name="add" size={18} />
              <span>Log</span>
            </button>

            {/* Search entry point below md, where the inline search is hidden */}
            <button
              type="button"
              onClick={() => setShowSearch(true)}
              className="md:hidden p-3 min-w-[44px] min-h-[44px] rounded-lg text-primary-600 dark:text-gold hover:bg-primary-50 dark:hover:bg-navy-800 transition-colors flex items-center justify-center"
              aria-label="Search"
            >
              <Icon name="search" size={24} />
            </button>

            {/* User Menu (Desktop) */}
            {/* Must stay below the mobile overlay (z-[60]) and drawer (z-[70]); they
                share this nav's stacking context, so a higher value here would
                draw the dropdown on top of the open side menu. */}
            <div className="hidden sm:block relative z-50" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setShowDropdown(!showDropdown)}
                className="flex items-center space-x-2 px-4 py-2 text-sm font-body font-medium text-primary-600 dark:text-warm-gray hover:bg-primary-50 dark:hover:bg-navy-800 rounded-lg transition-colors"
                {...(dropdownExpanded === "true"
                  ? { "aria-expanded": "true" }
                  : { "aria-expanded": "false" })}
                aria-haspopup="true"
              >
                <span>{user.username}</span>
                <Icon name="expand" size={16} className={`transition-transform ${showDropdown ? "rotate-180" : ""}`} />
              </button>

              {showDropdown && (
                <div className="absolute right-0 mt-2 w-48 bg-white dark:bg-navy-800 rounded-xl shadow-xl py-2 z-50 border-2 border-primary-500/10 dark:border-gold/20 backdrop-blur-sm">
                  <Link
                    to="/settings"
                    className="flex items-center justify-between px-4 py-2.5 text-sm font-body text-slate dark:text-warm-gray hover:bg-primary-50 dark:hover:bg-navy-700 hover:text-primary-600 dark:hover:text-gold transition-colors"
                    onClick={() => setShowDropdown(false)}
                  >
                    Settings
                  </Link>
                  <button
                    type="button"
                    onClick={toggleTheme}
                    className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm font-body text-slate dark:text-warm-gray hover:bg-primary-50 dark:hover:bg-navy-700 hover:text-primary-600 dark:hover:text-gold transition-colors"
                  >
                    {isDarkMode ? "Light mode" : "Dark mode"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowDropdown(false);
                      handleLogout();
                    }}
                    className="block w-full text-left px-4 py-2.5 text-sm font-body text-slate dark:text-warm-gray hover:bg-red-50 dark:hover:bg-red-900/20 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                  >
                    Logout
                  </button>
                </div>
              )}
            </div>

            {/* Mobile Menu Toggle */}
            <button
              type="button"
              onClick={() => setShowMobileMenu(!showMobileMenu)}
              className="lg:hidden p-3 min-w-[44px] min-h-[44px] rounded-lg text-primary-600 dark:text-gold hover:bg-primary-50 dark:hover:bg-navy-800 transition-colors flex items-center justify-center"
              aria-label={showMobileMenu ? "Close menu" : "Open menu"}
              {...(mobileMenuExpanded === "true"
                ? { "aria-expanded": "true" }
                : { "aria-expanded": "false" })}
            >
              {showMobileMenu ? (
                <Icon name="close" size={24} />
              ) : (
                <Icon name="menu" size={24} />
              )}
            </button>
          </div>
        </div>
      </div>

    </nav>

      {/*
        The overlay and drawer are siblings of the <nav>, not children: the nav's
        backdrop-blur makes it the containing block for position:fixed, so inside it
        they were sized to the 64px navbar instead of the screen (a short drawer with
        its link list squashed to nothing, and no dimming over the page).
      */}
      {/* Full-screen search for phones */}
      {showSearch && (
        <div
          className="fixed inset-0 z-[80] md:hidden bg-white dark:bg-navy-900 overflow-y-auto overscroll-contain px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]"
          role="dialog"
          aria-modal="true"
          aria-label="Search"
        >
          <div className="flex items-start gap-2">
            <div className="flex-1 min-w-0">
              <GlobalSearch embedded onClose={() => setShowSearch(false)} />
            </div>
            <button
              type="button"
              onClick={() => setShowSearch(false)}
              className="min-w-[44px] min-h-[44px] rounded-lg text-slate dark:text-warm-gray hover:bg-primary-50 dark:hover:bg-navy-800 transition-colors flex items-center justify-center"
              aria-label="Close search"
            >
              <Icon name="close" size={24} />
            </button>
          </div>
        </div>
      )}

      <CaptureSheet isOpen={showCapture} onClose={() => setShowCapture(false)} />

      {/* Mobile Menu Overlay */}
      {showMobileMenu && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[60] lg:hidden"
          onClick={() => setShowMobileMenu(false)}
          aria-hidden="true"
        />
      )}

      {/* Mobile Menu Drawer */}
      <div
        ref={mobileMenuRef}
        className={`fixed top-0 right-0 bottom-0 w-64 sm:w-72 bg-white dark:bg-navy-900 z-[70] transform transition-transform duration-300 ease-in-out lg:hidden ${
          showMobileMenu ? "translate-x-0 shadow-2xl" : "translate-x-full"
        }`}
      >
        <div
          className="relative flex flex-col h-full bg-white dark:bg-navy-900"
        >
          {/* Mobile Menu Header */}
          <div className="flex items-center justify-between p-4 border-b border-primary-500/10 dark:border-gold/20 bg-white dark:bg-navy-900">
            <span className="text-lg font-display font-bold text-primary-600 dark:text-gold">
              Menu
            </span>
            <button
              type="button"
              onClick={() => setShowMobileMenu(false)}
              className="p-3 min-w-[44px] min-h-[44px] rounded-lg text-slate dark:text-warm-gray hover:bg-primary-50 dark:hover:bg-navy-800 transition-colors flex items-center justify-center"
              aria-label="Close menu"
            >
              <Icon name="close" size={20} />
            </button>
          </div>

          {/* On short (landscape) screens the links and user block scroll together; taller screens keep the user block pinned. */}
          <div className="flex-1 min-h-0 flex flex-col [@media(max-height:520px)]:overflow-y-auto">
          {/* Mobile Navigation Links */}
          <nav className="flex-1 min-h-0 overflow-y-auto [@media(max-height:520px)]:flex-none [@media(max-height:520px)]:overflow-visible py-4 px-2 space-y-1 bg-white dark:bg-navy-900" aria-label="Menu">
            {/* The bottom tab bar (and its Log button) is hidden from md up */}
            <button
              type="button"
              onClick={() => {
                setShowMobileMenu(false);
                setShowCapture(true);
              }}
              aria-haspopup="dialog"
              className="hidden md:block w-full text-left px-4 py-2.5 text-base rounded-lg font-body font-medium text-primary-600 dark:text-gold bg-primary-50 dark:bg-navy-800 hover:bg-primary-100 dark:hover:bg-navy-700 transition-colors"
            >
              Log
            </button>
            {navLinks.map((link) => (
              <div key={link.path}>
                <NavLink
                  path={link.path}
                  label={link.label}
                  onClick={link.onClick}
                  isActive={link.children ? isActivePath(link.path) : isEntryActive(link)}
                  onCloseMobileMenu={closeMobileMenu}
                  badge={link.badge}
                  busy={link.busy}
                  mobile
                />
                {link.children && (
                  <div className="ml-4 pl-2 border-l border-primary-500/10 dark:border-navy-700 space-y-1 mt-1">
                    {link.children.map((child) => (
                      <NavLink
                        key={child.path}
                        path={child.path}
                        label={child.label}
                        isActive={isEntryActive(child)}
                        onCloseMobileMenu={closeMobileMenu}
                        mobile
                      />
                    ))}
                  </div>
                )}
              </div>
            ))}
          </nav>

          {/* Mobile User Section */}
          <div className="flex-none mt-auto border-t border-primary-500/10 dark:border-gold/20 p-4 bg-white dark:bg-navy-900">
            <div className="flex items-center space-x-3 mb-3 px-2">
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary-500 to-primary-600 dark:from-accent-400 dark:to-accent-600 flex items-center justify-center">
                <span className="text-white font-medium text-sm">
                  {user.username.charAt(0).toUpperCase()}
                </span>
              </div>
              <div>
                <p className="font-medium text-charcoal dark:text-warm-gray">
                  {user.username}
                </p>
                <p className="text-sm text-slate dark:text-warm-gray/70 truncate">
                  {user.email}
                </p>
              </div>
            </div>
            <Link
              to="/settings"
              className="flex items-center justify-center gap-2 w-full px-4 py-3 rounded-lg font-medium text-primary-600 dark:text-gold bg-primary-50 dark:bg-navy-800 hover:bg-primary-100 dark:hover:bg-navy-700 transition-colors mb-2"
              onClick={() => setShowMobileMenu(false)}
            >
              Settings
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              className="block w-full px-4 py-3 mb-2 text-center rounded-lg font-medium text-primary-600 dark:text-gold bg-primary-50 dark:bg-navy-800 hover:bg-primary-100 dark:hover:bg-navy-700 transition-colors"
            >
              {isDarkMode ? "Light mode" : "Dark mode"}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowMobileMenu(false);
                handleLogout();
              }}
              className="block w-full px-4 py-3 text-center rounded-lg font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 hover:bg-red-100 dark:hover:bg-red-900/30 transition-colors"
            >
              Logout
            </button>
          </div>
          </div>
        </div>
      </div>
    </>
  );
});

export default Navbar;
