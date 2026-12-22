export type ScheduleLayoutItem = {
  id: string;
  startMinute: number;
  endMinute: number;
};

export type LaidOutScheduleItem<T extends ScheduleLayoutItem> = T & {
  lane: number;
  lanes: number;
};

export function layoutScheduleItems<T extends ScheduleLayoutItem>(items: T[]): LaidOutScheduleItem<T>[] {
  const sorted = [...items].sort((left, right) =>
    left.startMinute - right.startMinute || left.endMinute - right.endMinute || left.id.localeCompare(right.id),
  );
  const laidOut: LaidOutScheduleItem<T>[] = [];
  let cluster: T[] = [];
  let clusterEnd = 0;

  function flushCluster() {
    if (cluster.length === 0) return;
    const laneEnds: number[] = [];
    const placed = cluster.map((item) => {
      let lane = laneEnds.findIndex((end) => end <= item.startMinute);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(item.endMinute);
      } else {
        laneEnds[lane] = item.endMinute;
      }
      return { ...item, lane };
    });
    const lanes = Math.max(1, laneEnds.length);
    for (const item of placed) laidOut.push({ ...item, lanes });
    cluster = [];
    clusterEnd = 0;
  }

  for (const item of sorted) {
    if (cluster.length > 0 && item.startMinute >= clusterEnd) flushCluster();
    clusterEnd = cluster.length === 0 ? item.endMinute : Math.max(clusterEnd, item.endMinute);
    cluster.push(item);
  }
  flushCluster();
  return laidOut;
}
