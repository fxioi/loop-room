/** Registry of open modals so only the topmost answers Escape (LR-M7). */
const stack: symbol[] = []

export const modalStack = {
  push(id: symbol): void {
    stack.push(id)
  },
  remove(id: symbol): void {
    const index = stack.lastIndexOf(id)
    if (index >= 0) stack.splice(index, 1)
  },
  isTop(id: symbol): boolean {
    return stack[stack.length - 1] === id
  },
}
