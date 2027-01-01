let invRows = 0, invEdges = 0, invEvents = 0;
function invLogReset() {
  invRows = invEdges = invEvents = 0;
}
function invLogAllowed(e: string, input: boolean) {
  if (input) return ++invEvents <= 16;
  if (e === "change") return ++invEdges <= 32;
  return ++invRows <= 36 || e === "retry";
}
function invRecord(o: SLState, v: SLInv, t: number, e: string, was: string, ms: number, ok: number) {
  try {
    const { a, h } = v;
    console.log(
      "[SQINV] " +
        JSON.stringify({
          r: tickets.b20Round,
          t: Math.round(t * 100) / 100,
          i: v.i,
          q: o.q,
          e,
          a,
          was,
          ms,
          h,
          ok,
          m: +!!o.menu,
          u: +slUnlock.has(o.id),
          n: v.n,
          g: v.g
        })
    );
  } catch {}
}
