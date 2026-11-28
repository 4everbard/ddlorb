export function EditIcon() {
  return (
    <svg
      className="edit-icon"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M2.7 11.6 2.2 13.8l2.2-.5 7.7-7.7-1.7-1.7-7.7 7.7Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="m10.4 3.9 1.7 1.7"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function TrashIcon() {
  return (
    <svg
      className="trash-icon"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M3 4.5h10M6 4.5V3.3c0-.4.3-.8.8-.8h2.4c.5 0 .8.4.8.8v1.2M4.3 4.5l.6 8.1c0 .5.4.9.9.9h4.4c.5 0 .9-.4.9-.9l.6-8.1"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M6.5 7v4M9.5 7v4"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function PinIcon() {
  return (
    <svg
      className="pin-icon"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M8 12.6V3.4M4.3 7.1 8 3.4l3.7 3.7"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M3.4 13.6h9.2"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  )
}

/** `off` draws the slashed eye used while the key is visible. */
export function EyeIcon({ off = false }: { off?: boolean }) {
  return (
    <svg
      className="eye-icon"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M1.8 8s2.2-4.1 6.2-4.1S14.2 8 14.2 8s-2.2 4.1-6.2 4.1S1.8 8 1.8 8Z"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <circle
        cx="8"
        cy="8"
        r="1.9"
        stroke="currentColor"
        strokeWidth="1.2"
      />
      {off && (
        <path
          d="m2.2 2.2 11.6 11.6"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
      )}
    </svg>
  )
}
