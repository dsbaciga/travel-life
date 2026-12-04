/** `aria-invalid`, `aria-describedby` and the error border class for an input with a message. */
export function fieldErrorProps(errorId: string, message?: string) {
  return {
    'aria-invalid': message ? (true as const) : undefined,
    'aria-describedby': message ? errorId : undefined,
    errorClass: message ? 'input-error' : '',
  };
}
