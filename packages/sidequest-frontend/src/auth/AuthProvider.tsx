import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { AuthContext, type MfaStatus } from "./useAuth";

export function AuthProvider({
  children
}: {
  children: ReactNode;
}) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [mfaStatus, setMfaStatus] =
    useState<MfaStatus>("checking");
  const [mfaSession, setMfaSession] = useState<Session | null>(null);
  const currentUserId = useRef<string | null>(null);
  useEffect(() => {
    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange(
      (event, nextSession) => {
        setSession(nextSession);
        setLoading(false);

        if (!nextSession) {
          currentUserId.current = null;
          setMfaSession(null);
          setMfaStatus("satisfied");
        } else if (
          currentUserId.current !== nextSession.user.id ||
          event === "MFA_CHALLENGE_VERIFIED"
        ) {
          currentUserId.current = nextSession.user.id;
          setMfaStatus("checking");
          setMfaSession(nextSession);
        }
      }
    );
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    let active = true;
    const accessToken = mfaSession?.access_token;
    if (!accessToken) {
      return () => {
        active = false;
      };
    }

    async function checkMfa() {
      const { data, error } =
        await supabase.auth.mfa.getAuthenticatorAssuranceLevel(
          accessToken
        );
      if (!active) return;
      if (error) {
        setMfaStatus("error");
        return;
      }
      setMfaStatus(
        data.currentLevel === "aal1" && data.nextLevel === "aal2"
          ? "required"
          : "satisfied"
      );
    }
    void checkMfa();
    return () => {
      active = false;
    };
  }, [mfaSession]);

  return (
    <AuthContext.Provider value={{ session, loading, mfaStatus }}>
      {children}
    </AuthContext.Provider>
  );
}
