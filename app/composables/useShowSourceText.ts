/** "Afficher le français": the default language's text above translated fields (remembered). */
export function useShowSourceText() {
  return useLocalStorage('mz-admin-show-source', true)
}
