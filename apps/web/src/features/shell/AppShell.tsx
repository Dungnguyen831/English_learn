"use client";

import {
  AudioWaveform,
  BarChart3,
  BookOpen,
  ExternalLink,
  Flame,
  Home,
  Library,
  LogIn,
  LogOut,
  ShieldAlert,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo, type ReactNode } from "react";
import { sortDueBossCards } from "@english-learn/domain";
import { useFirebase } from "@/core/firebase/FirebaseProvider";
import { ThemeToggle } from "@/core/ui";
import styles from "./AppShell.module.css";

interface NavItem {
  href: string;
  label: string;
  mobileLabel?: string;
  icon: typeof Home;
  badgeKey?: "boss";
}

const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Hôm nay", icon: Home },
  { href: "/library", label: "Kho màn chơi", mobileLabel: "Kho", icon: Library },
  { href: "/vocab", label: "Từ vựng", mobileLabel: "Từ vựng", icon: BookOpen },
  { href: "/boss-fight", label: "Boss Fight", mobileLabel: "Boss", icon: ShieldAlert, badgeKey: "boss" },
  { href: "/profile", label: "Tiến độ", icon: BarChart3 },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const {
    user,
    profile,
    fsrsCards,
    authError,
    externalSignInUrl,
    signingIn,
    signInWithGoogle,
    signOutUser,
  } = useFirebase();

  const dueCount = useMemo(
    () => (user ? sortDueBossCards(fsrsCards).length : 0),
    [fsrsCards, user]
  );

  const xpPct = Math.min(
    100,
    Math.round((profile.dailyXp / Math.max(1, profile.dailyGoalXp)) * 100)
  );

  return (
    <div className={styles.shell}>
      <a href="#main-content" className="skip-link visually-hidden">
        Bỏ qua điều hướng
      </a>

      <aside className={styles.sidebar}>
        <Link href="/" className={styles.brand}>
          <span className={styles.brandMark} aria-hidden="true">
            <AudioWaveform size={17} strokeWidth={2.3} />
          </span>
          <span>EchoFlow</span>
        </Link>

        <nav aria-label="Điều hướng chính">
          <ul className={styles.navList}>
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);

              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={`${styles.navLink} ${
                      isActive ? styles.navLinkActive : ""
                    }`.trim()}
                    aria-current={isActive ? "page" : undefined}
                  >
                    <span className={styles.navLinkLeft}>
                      <Icon size={17} aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    {item.badgeKey === "boss" && dueCount > 0 ? (
                      <span className={styles.duePill} aria-label={`${dueCount} câu cần ôn`}>
                        {dueCount}
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className={styles.sidebarFooter}>
          <div className={styles.dailyCard}>
            <div className={styles.dailyTop}>
              <span>Mục tiêu ngày</span>
              <span className={styles.streakText}>
                <Flame size={13} aria-hidden="true" />
                {profile.streakCount} ngày
              </span>
            </div>
            <div
              className={styles.xpTrack}
              role="progressbar"
              aria-label="Tiến độ XP hôm nay"
              aria-valuemin={0}
              aria-valuemax={profile.dailyGoalXp}
              aria-valuenow={profile.dailyXp}
            >
              <div className={styles.xpFill} style={{ inlineSize: `${xpPct}%` }} />
            </div>
            <span className={styles.dailySub}>
              {profile.dailyXp} / {profile.dailyGoalXp} XP ({xpPct}%)
            </span>
          </div>

          {user ? (
            <div className={styles.accountRow}>
              <span className={styles.accountName} title={user.email ?? profile.displayName}>
                {user.displayName || profile.displayName}
              </span>
              <button
                type="button"
                onClick={() => void signOutUser()}
                className={styles.authMiniBtn}
                aria-label="Đăng xuất"
              >
                <LogOut size={14} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              disabled={signingIn}
              className={styles.googleBtn}
            >
              <LogIn size={15} aria-hidden="true" />
              <span>{signingIn ? "Đang đăng nhập…" : "Sign in with Google"}</span>
            </button>
          )}

          <ThemeToggle />
        </div>
      </aside>

      <div className={styles.mainWrap}>
        <header className={styles.mobileHeader}>
          <Link href="/" className={styles.brand}>
            <span className={styles.brandMark} aria-hidden="true">
              <AudioWaveform size={16} strokeWidth={2.3} />
            </span>
            <span>EchoFlow</span>
          </Link>

          <div className={styles.mobileActions}>
            {user ? (
              <button
                type="button"
                onClick={() => void signOutUser()}
                className={styles.authMiniBtn}
                aria-label="Đăng xuất"
              >
                <LogOut size={15} aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                disabled={signingIn}
                className={styles.mobileGoogleBtn}
              >
                <LogIn size={14} aria-hidden="true" />
                <span>Đăng nhập</span>
              </button>
            )}
            <ThemeToggle compact />
          </div>
        </header>

        {authError || externalSignInUrl ? (
          <div className={styles.authBanner} role="alert">
            <span>{authError ?? "Mở trang trong trình duyệt để đăng nhập Google."}</span>
            {externalSignInUrl ? (
              <a
                href={externalSignInUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.externalLink}
              >
                <span>Open in Browser to Sign In</span>
                <ExternalLink size={13} aria-hidden="true" />
              </a>
            ) : null}
          </div>
        ) : null}

        <main id="main-content" className={styles.main} tabIndex={-1}>
          {children}
        </main>

        <nav className={styles.bottomNav} aria-label="Điều hướng di động">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`${styles.bottomLink} ${
                  isActive ? styles.bottomLinkActive : ""
                }`.trim()}
                aria-current={isActive ? "page" : undefined}
              >
                <Icon size={18} aria-hidden="true" />
                <span>{item.mobileLabel ?? item.label}</span>
                {item.badgeKey === "boss" && dueCount > 0 ? (
                  <span className={styles.badgeDot}>{dueCount}</span>
                ) : null}
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
