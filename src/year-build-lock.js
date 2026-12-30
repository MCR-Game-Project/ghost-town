// Keep the first requested year until its town has mounted and rendered.
// A transition (construction/demolition) also has to finish before advancing.
export function createYearBuildLock(onChange = () => {}) {
  let year = null;
  let mounted = false;
  const release = () => {
    if (year === null) return false;
    year = null;
    mounted = false;
    onChange(null);
    return true;
  };
  return {
    get busy() { return year !== null; },
    begin(nextYear) {
      if (year !== null) return false;
      year = nextYear;
      mounted = false;
      onChange(year);
      return true;
    },
    mounted() { if (year !== null) mounted = true; },
    rendered(transitionActive = false) {
      return mounted && !transitionActive ? release() : false;
    },
    fail: release,
  };
}
