// Keep every local item in its original position, including the combined 34–36 group.
export function mergeGallery(localGroups, additions) {
  const groups = localGroups.map(({ generation, items }) => ({ generation, items: [...items] }))
  const byGeneration = new Map()
  for (const group of groups) {
    for (const value of String(group.generation).split(' & ')) {
      byGeneration.set(Number(value), group)
    }
  }

  for (const { generation, ...photo } of additions) {
    if (!byGeneration.has(generation)) {
      const group = { generation, items: [] }
      groups.push(group)
      byGeneration.set(generation, group)
    }
    const group = byGeneration.get(generation)
    if (!group.items.some(({ image }) => image === photo.image)) group.items.push(photo)
  }
  return groups.sort((a, b) => parseInt(b.generation, 10) - parseInt(a.generation, 10))
}
