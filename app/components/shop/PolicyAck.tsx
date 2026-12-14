"use client";

import { useEffect } from "react";
import { markPolicyRead, policyKeyFromPath } from "./policy-ack";

/** Marca la política como leída tras unos segundos en la página o al hacer scroll. */
export function PolicyAck() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    const key = policyKeyFromPath(window.location.pathname);
    if (!key) return;

    let done = false;
    function finish() {
      if (done) return;
      done = true;
      markPolicyRead(key!);
    }

    const timer = window.setTimeout(finish, 4000);
    function onScroll() {
      const doc = document.documentElement;
      const scrolled = window.scrollY + window.innerHeight;
      if (scrolled >= doc.scrollHeight * 0.55) finish();
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  return null;
}
