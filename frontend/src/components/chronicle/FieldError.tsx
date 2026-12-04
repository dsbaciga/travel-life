interface FieldErrorProps {
  id: string;
  message?: string;
}

/** Validation text under a field. Pair with `fieldErrorProps` (in `fieldErrorProps.ts`) on the input. */
export default function FieldError({ id, message }: FieldErrorProps) {
  if (!message) return null;
  return (
    <p id={id} className="error-message text-xs" role="alert">
      {message}
    </p>
  );
}
