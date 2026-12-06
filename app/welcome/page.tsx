import type { Metadata } from 'next';
import WelcomeExperience from '@/components/welcome/WelcomeExperience';

// „Intro erneut ansehen“: dieselbe Szene als eigene Seite, danach zur Startseite.
export const metadata: Metadata = {
  title: 'Intro',
  robots: { index: false, follow: true },
};

export default function WelcomePage() {
  return <WelcomeExperience mode="page" />;
}
