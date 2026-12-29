/** Creates an element for the performance-critical overlays that bypass Vue. */
export function element(className: string, parent: HTMLElement, text = ''): HTMLElement {
  const node = document.createElement('div')
  node.className = className
  node.textContent = text
  parent.append(node)
  return node
}

/** Writes text only when it changed, to avoid useless layout work. */
export function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text
}
