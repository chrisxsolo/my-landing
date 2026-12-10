import s from "./favorites.module.css";
export default function FavoriteButton({
  selected,
  disabled,
  filename,
  toggle,
  overlay = false,
}: {
  selected: boolean;
  disabled?: boolean;
  filename: string;
  toggle: () => void;
  overlay?: boolean;
}) {
  return (
    <button
      type="button"
      className={overlay ? s.heartOverlay : s.heart}
      aria-pressed={selected}
      aria-label={`${selected ? "Remove" : "Add"} ${filename} ${selected ? "from" : "to"} favorites`}
      disabled={disabled}
      onClick={toggle}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        width="21"
        height="21"
        fill={selected ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.5"
      >
        <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z" />
      </svg>
    </button>
  );
}
