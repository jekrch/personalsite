import { FC, ReactNode } from "react"
import { useLocation } from "react-router"

// Every page but home keeps to a narrow reading column. Only its text does:
// the top of a project's page runs wider.
const PageColumn: FC<{ children: ReactNode }> = ({ children }) => {
  const { pathname } = useLocation()
  return <main id="main" tabIndex={-1} className={`app site-main ${pathname === "/" ? "" : "site-main--reading"}`}>{children}</main>
}

export default PageColumn
