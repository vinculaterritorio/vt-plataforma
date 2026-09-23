"use client";

import React from "react";
import { Button, Input } from "@vt/ui";
import styles from "./page.module.css";

export default function LoginPage() {
  const [email, setEmail] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    // OAuth redirect: /api/v1/auth/login
    window.location.href = `/api/v1/auth/login?email=${encodeURIComponent(email)}`;
  };

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <h1>VinculaTerritorio</h1>
        <p>Ingresa con tu organización</p>
        <form onSubmit={handleLogin} className={styles.form}>
          <Input
            type="email"
            placeholder="tu@organización.cl"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <Button type="submit" loading={loading} size="lg">
            Continuar con Google
          </Button>
        </form>
        <p className={styles.help}>OAuth PKCE · Sesión segura · HttpOnly cookies</p>
      </div>
    </div>
  );
}
