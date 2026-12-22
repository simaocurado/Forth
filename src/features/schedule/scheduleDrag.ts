export function rangeForScheduleDrag(anchorMinute: number, pointerMinute: number) {
  const boundary = Math.max(0, Math.min(1439, Math.ceil(pointerMinute / 30) * 30));
  return {
    startMinute: boundary < anchorMinute ? boundary : anchorMinute,
    endMinute: boundary < anchorMinute ? anchorMinute : boundary > anchorMinute ? boundary : Math.min(1439, anchorMinute + 30),
  };
}
