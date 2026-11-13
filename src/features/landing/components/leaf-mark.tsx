import { Icon } from "@/components/ui/icon";

/** The approved NABTA leaf mark, in the brand tile. */
export function LeafMark({ size = 40 }: { size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="grid place-items-center rounded-xl bg-plant-600 text-white"
      style={{ width: size, height: size }}
    >
      <Icon name="leaf" size={size >= 40 ? 20 : 16} />
    </span>
  );
}
