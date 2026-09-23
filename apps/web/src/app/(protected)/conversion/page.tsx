"use client";

import React from "react";
import { PageHeader, Button, Input } from "@vt/ui";
import styles from "./page.module.css";

export default function ConversionPage() {
  const [needId, setNeedId] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState("");

  const handleConvert = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/v1/challenges", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          needId,
          title,
          status: "draft",
        }),
        credentials: "include",
      });

      if (response.ok) {
        const { id } = await response.json();
        window.location.href = `/challenges/${id}`;
      } else {
        setError("Error al crear desafío");
      }
    } catch (err) {
      setError("Error de conexión");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <PageHeader title="Convertir a Desafío" visibility="organization" />

      <form onSubmit={handleConvert} className={styles.form}>
        <Input
          placeholder="ID de necesidad"
          value={needId}
          onChange={(e) => setNeedId(e.target.value)}
          required
        />
        <Input
          placeholder="Título del desafío"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
        />
        {error && <p className={styles.error}>{error}</p>}
        <Button type="submit" loading={loading} size="lg">
          Crear desafío
        </Button>
      </form>
    </>
  );
}
