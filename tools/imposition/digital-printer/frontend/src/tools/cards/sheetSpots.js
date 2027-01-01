// For the sheet preview: which page lies in each spot of a sheet with several designs.
//   kind = one of plan.run.kinds    renders / made = pictures in the order of plan.art
export function spotPieces(plan, kind, side, renders, made) {
  return (index) => {
    const d = plan.designs[kind ? kind.spots[index] : 0];
    const i = side === 1 ? d.back : d.front;
    if (i === null) return null; // this side of the design stays white
    return { render: renders[i], page: plan.art[i].page, fit: plan.art[i].fit, made: made ? made[i] : null };
  };
}

// "8 × design 1" / "1 × designs 1 and 2 together"
export function kindText(kind) {
  const list = [...new Set(kind.spots)].map((i) => i + 1);
  return list.length === 1 ? `design ${list[0]}` : list.length <= 4 ? `designs ${list.slice(0, -1).join(', ')} and ${list[list.length - 1]} together` : `${list.length} designs together`;
}
