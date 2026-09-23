"use client";

import React from "react";
import { PageHeader, AiPanel, Button } from "@vt/ui";
import styles from "./page.module.css";

export default function NeedDetailPage({ params }: { params: { id: string } }) {
  const [description, setDescription] = React.useState("Necesidad original...");
  const [applying, setApplying] = React.useState(false);

  const handleApply = async (finalText: string, wasEdited: boolean) => {
    setApplying(true);
    setDescription(finalText);
    // TODO: POST /api/v1/needs/{id} with finalText
    setApplying(false);
  };

  const suggestedText = "Necesidad mejorada por IA con estructura profesional...";

  return (
    <>
      <PageHeader title="Necesidad" visibility="organization">
        <Button>Enviar</Button>
      </PageHeader>

      <div className={styles.content}>
        <AiPanel
          originalText={description}
          suggestedText={suggestedText}
          onApply={handleApply}
          loading={applying}
          label="Mejora de estructura"
        />
      </div>
    </>
  );
}
