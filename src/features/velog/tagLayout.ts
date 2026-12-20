// The first width is "전체". Keep the original order and reserve space for a
// selected tag beyond the visible prefix, followed by the picker button.
export function tagPrefixLength(
  widths: number[], available: number, gap: number, more: number, selected: number,
) {
  const start = { row: 1, used: 0 };
  const append = ({ row, used }: typeof start, width: number) => {
    const next = used ? used + gap + width : width;
    return next <= available ? { row, used: next } : { row: row + 1, used: width };
  };

  let position = start;
  let prefix = 1;
  for (let i = 0; i < widths.length; i++) {
    position = append(position, widths[i]);
    if (position.row > 2) return prefix;
    const pinned = selected > i ? append(position, widths[selected]) : position;
    if (append(pinned, more).row <= 2) prefix = i + 1;
  }
  return widths.length;
}
