'use client';

import { useState } from 'react';
import styles from './InlineEdit.module.css';

interface InlineEditProps {
  value: string;
  onSave: (newValue: string) => Promise<void>;
  placeholder?: string;
  maxLength?: number;
}

export function InlineEdit({ value, onSave, placeholder, maxLength }: InlineEditProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [currentValue, setCurrentValue] = useState(value);
  const [isSaving, setIsSaving] = useState(false);

  const handleSave = async () => {
    if (currentValue !== value) {
      setIsSaving(true);
      try {
        await onSave(currentValue);
      } finally {
        setIsSaving(false);
      }
    }
    setIsEditing(false);
  };

  const handleCancel = () => {
    setCurrentValue(value);
    setIsEditing(false);
  };

  if (!isEditing) {
    return (
      <button
        className={styles.displayMode}
        onClick={() => setIsEditing(true)}
        type="button"
      >
        {value || placeholder}
      </button>
    );
  }

  return (
    <div className={styles.editMode}>
      <input
        type="text"
        value={currentValue}
        onChange={(e) => setCurrentValue(e.target.value)}
        maxLength={maxLength}
        autoFocus
        onKeyDown={(e) => {
          if (e.key === 'Enter') handleSave();
          if (e.key === 'Escape') handleCancel();
        }}
      />
      <div className={styles.actions}>
        <button onClick={handleSave} disabled={isSaving} type="button">
          {isSaving ? 'Guardando…' : '✓'}
        </button>
        <button onClick={handleCancel} disabled={isSaving} type="button">
          ✕
        </button>
      </div>
    </div>
  );
}
