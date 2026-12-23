// Read-only adapter for the existing approved-photo rendering queue.
// The admin API remains authoritative; this adapter never publishes a model.
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);
export function reconstructionJob(item, requestedId) {
  if (!item || !validId(requestedId) || item.id !== requestedId ||
      item.status !== 'requested' || !validId(item.submissionId) ||
      typeof item.buildingId !== 'string' || !item.buildingId || item.buildingId === 'unknown' ||
      !Number.isInteger(item.round) || item.round < 1) {
    throw Error('Only a waiting approved-photo rendering request can be reconstructed.');
  }
  return {
    name: item.building || 'Approved building photo',
    town: '',
    date: item.year || '',
    photoId: item.submissionId,
    job: { renderingId: item.id, submissionId: item.submissionId, buildingId: item.buildingId, round: item.round },
  };
}
