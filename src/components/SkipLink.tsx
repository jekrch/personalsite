import { FC, MouseEvent } from "react"

// First stop for the keyboard: past the menu, straight to the page
const SkipLink: FC = () => {
  const skip = (e: MouseEvent) => {
    e.preventDefault()
    document.getElementById("main")?.focus()
  }
  return <a href="#main" onClick={skip} className="skip-link">Skip to content</a>
}

export default SkipLink
