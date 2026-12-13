const startMinutes = (value) => {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value || '');
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

export function recommendSwapAssignments(sourceAssignment, assignments) {
  return assignments
    .map((assignment, index) => {
      const source = sourceAssignment?.shift;
      const target = assignment?.shift;
      const matches = [];
      if (source?.department && source.department === target?.department) matches.push('same department');
      if (source?.type && source.type === target?.type) matches.push('same shift type');
      const sourceStart = startMinutes(source?.startTime);
      const targetStart = startMinutes(target?.startTime);
      if (sourceStart !== null && targetStart !== null && Math.abs(sourceStart - targetStart) <= 120) {
        matches.push('similar start time');
      }
      return { assignment, matches, index };
    })
    .sort((a, b) =>
      b.matches.length - a.matches.length ||
      String(a.assignment?.assignedDate || '').localeCompare(String(b.assignment?.assignedDate || '')) ||
      a.index - b.index
    )
    .map(({ assignment, matches }) => ({ assignment, matches }));
}
