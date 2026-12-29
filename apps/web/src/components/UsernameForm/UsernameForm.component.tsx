"use client";

import { Button } from "@meeplewall/ui/molecules/Button";
import { TextInput } from "@meeplewall/ui/molecules/TextInput";
import { useUsernameForm } from "./UsernameForm.hooks";
import styles from "./UsernameForm.module.css";

/**
 * Opens any BGG user's collection by name. While that page is on its way the button is drawn
 * disabled, still focusable, and a status line says so.
 */
export function UsernameForm() {
  const { fieldRef, value, error, isPending, handleChange, handleSubmit } =
    useUsernameForm();

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate>
      <div className={styles.row}>
        <TextInput
          ref={fieldRef}
          id="bgg-username"
          className={styles.field}
          label="BoardGameGeek username"
          value={value}
          onChange={handleChange}
          placeholder="themetalfleece"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          aria-invalid={error !== null}
          aria-describedby={error === null ? undefined : "bgg-username-error"}
        />
        <Button type="submit" aria-disabled={isPending ? "true" : undefined}>
          Open collection
        </Button>
      </div>
      {error !== null && (
        <p id="bgg-username-error" className={styles.error} role="alert">
          {error}
        </p>
      )}
      <p className={styles.status} role="status">
        {isPending ? "Opening the collection." : ""}
      </p>
    </form>
  );
}
