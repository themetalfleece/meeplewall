import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { routes, validateUsername } from "@/lib/navigation/route-params";

/** What the form says about `value`, a name `validateUsername` refused. */
function usernameError(value: string): string {
  if (value.trim() === "") {
    return "Enter a BoardGameGeek username.";
  }

  return "A BoardGameGeek username has up to 50 letters, digits, spaces, dots, dashes or underscores, and starts with a letter, digit or underscore.";
}

/**
 * State for the "open a collection" form: the typed name, its error, and the handlers. A refused
 * name puts focus back on the field, wherever the submit came from. `isPending` holds from the
 * submit until the collection's page shows, and a second submit meanwhile does nothing.
 */
export function useUsernameForm() {
  const router = useRouter();
  const fieldRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleChange(event: { target: { value: string } }) {
    setValue(event.target.value);
    setError(null);
  }

  function handleSubmit(event: { preventDefault: () => void }) {
    event.preventDefault();
    if (isPending) {
      return;
    }
    const username = validateUsername(value);
    if (username === null) {
      setError(usernameError(value));
      fieldRef.current?.focus();
      return;
    }
    startTransition(() => {
      router.push(routes.collection(username));
    });
  }

  return { fieldRef, value, error, isPending, handleChange, handleSubmit };
}
