"use client";

import React from "react";
import { PageHeader, Button, Input } from "@vt/ui";
import styles from "./page.module.css";

export default function ConversionPage() {
  const [needId, setNeedId] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  const handleConvert = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    // TODO: POST /api/v1/challenges with needId, title
    setLoading(false);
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
        <Button type="submit" loading={loading} size="lg">
          Crear desafío
        </Button>
      </form>
    </>
  );
}
