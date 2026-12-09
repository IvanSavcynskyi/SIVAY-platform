import { usePathname } from './router/navigation';
import PublicLayout from './layouts/PublicLayout';
import Home from './pages/Home/Home';
import MyFields from './pages/MyFields/MyFields';
import FieldDetails from './pages/MyFields/FieldDetails';
import NewAnalysis from './pages/NewAnalysis/NewAnalysis';
import Privacy from './pages/Privacy/Privacy';
import Terms from './pages/Terms/Terms';
import Contacts from './pages/Contacts/Contacts';
import Team from './pages/Team/Team';
import Profile from './pages/Profile/Profile';
import NotFound from './pages/NotFound/NotFound';

const normalize = (pathname) => pathname.replace(/\/+$/, '') || '/';

export default function App() {
  const pathname = usePathname();
  const currentPath = normalize(pathname);

  if (currentPath === '/fields') {
    return (
      <PublicLayout activeLink="fields">
        <MyFields />
      </PublicLayout>
    );
  }

  if (currentPath.startsWith('/fields/')) {
    const fieldId = currentPath.slice('/fields/'.length);
    return (
      <PublicLayout activeLink="fields">
        <FieldDetails fieldId={fieldId} />
      </PublicLayout>
    );
  }

  if (currentPath === '/analysis/new') {
    return (
      <PublicLayout activeLink="analysis">
        <NewAnalysis />
      </PublicLayout>
    );
  }

  if (currentPath === '/') {
    return (
      <PublicLayout activeLink="home">
        <Home />
      </PublicLayout>
    );
  }

  if (currentPath === '/about' || currentPath === '/team') {
    return (
      <PublicLayout activeLink="none">
        <Team />
      </PublicLayout>
    );
  }

  if (currentPath === '/privacy') {
    return (
      <PublicLayout activeLink="none">
        <Privacy />
      </PublicLayout>
    );
  }

  if (currentPath === '/terms') {
    return (
      <PublicLayout activeLink="none">
        <Terms />
      </PublicLayout>
    );
  }

  if (currentPath === '/contacts') {
    return (
      <PublicLayout activeLink="none">
        <Contacts />
      </PublicLayout>
    );
  }

  if (currentPath === '/profile') {
    return (
      <PublicLayout activeLink="profile">
        <Profile />
      </PublicLayout>
    );
  }

  return (
    <PublicLayout activeLink="none">
      <NotFound />
    </PublicLayout>
  );
}
