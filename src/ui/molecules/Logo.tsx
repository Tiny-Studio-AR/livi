import logoDark from '../../../assets/brand/livi-logo-dark.svg'
import logoLight from '../../../assets/brand/livi-logo-light.svg'

/** Logo completo (símbolo y palabra), en su versión para fondo claro u oscuro. */
export const Logo = ({ height = 22 }: { height?: number }) => (
  <>
    <img src={logoLight} alt="Livi" style={{ height }} draggable={false} className="dark:hidden" />
    <img
      src={logoDark}
      alt="Livi"
      style={{ height }}
      draggable={false}
      className="hidden dark:block"
    />
  </>
)
