"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  AUTH_CHANGED_EVENT,
  type ClientAuthUser,
  formatAnonymousPreview,
  notifyAuthChanged,
} from "@/lib/auth-forms";

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<ClientAuthUser | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  const loadSession = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch("/api/auth/me", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        signal,
      });
      if (!response.ok) {
        if (!signal?.aborted) {
          setUser(null);
        }
        return;
      }
      const data = (await response.json()) as { user?: ClientAuthUser };
      if (!signal?.aborted) {
        setUser(data.user ?? null);
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        return;
      }
      if (!signal?.aborted) {
        setUser(null);
      }
    }
  }, []);

  useEffect(() => {
    let controller = new AbortController();
    void loadSession(controller.signal);

    const handleAuthChanged = () => {
      controller.abort();
      controller = new AbortController();
      void loadSession(controller.signal);
    };

    window.addEventListener(AUTH_CHANGED_EVENT, handleAuthChanged);
    return () => {
      controller.abort();
      window.removeEventListener(AUTH_CHANGED_EVENT, handleAuthChanged);
    };
  }, [loadSession]);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
    } finally {
      setUser(null);
      notifyAuthChanged();
      setLoggingOut(false);
      router.push("/login");
    }
  }

  return (
    <header className="site-header">
      <nav className="navbar" aria-label="Navigasi Utama">
        <Link href="/" className="brand-link">
          <span>Skapi</span>
          <span className="brand-tag">USK SKPI</span>
        </Link>

        <div className="nav-links">
          <Link
            href="/leaderboard"
            className={`nav-link ${pathname === "/leaderboard" ? "nav-link-active" : ""}`}
          >
            Leaderboard
          </Link>

          {user ? (
            <>
              <Link
                href="/activities/new"
                className={`nav-link ${pathname === "/activities/new" ? "nav-link-active" : ""}`}
              >
                Catat Kegiatan
              </Link>
              <Link
                href="/activities/bulk"
                className={`nav-link ${pathname === "/activities/bulk" ? "nav-link-active" : ""}`}
              >
                Bulk Upload
              </Link>
              <Link
                href="/assistant"
                className={`nav-link ${pathname === "/assistant" ? "nav-link-active" : ""}`}
              >
                Asisten Official
              </Link>
              <Link
                href="/settings"
                className={`nav-link ${pathname === "/settings" ? "nav-link-active" : ""}`}
              >
                Pengaturan
              </Link>
              <span className="nav-user-pill" title={user.name}>
                <span>{user.name}</span>
                {user.isAnonymousName && (
                  <span className="nav-anon-badge">
                    Anonim ({formatAnonymousPreview(user.id)})
                  </span>
                )}
              </span>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleLogout}
                disabled={loggingOut}
              >
                {loggingOut ? "Keluar..." : "Keluar"}
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className={`nav-link ${pathname === "/login" ? "nav-link-active" : ""}`}
              >
                Masuk
              </Link>
              <Link href="/register" className="btn btn-primary">
                Daftar
              </Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
