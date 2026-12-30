/**
 * Carbon8's own marketing homepage, kept as a worked example of a full
 * landing page built from this library. The generated app's home page is
 * pages/Home.tsx; to make this one yours, point the `/` route at it.
 *
 * Route: /carbon8
 */

import { useTranslation } from 'react-i18next';
import { Carbon8Footer } from '../components/Carbon8Footer';
import { FAQSection } from '../components/FAQSection';
import { GrowthSection } from '../components/GrowthSection';
import Hero from '../components/Hero';
import { LogoStrip } from '../components/LogoStrip';
import { Nav } from '../components/Nav';
import { NewsletterSignup } from '../components/NewsletterSignup';
import { PillarsSection } from '../components/PillarsSection';
import { SEO } from '../components/SEO';
import { SectionHeading } from '../components/SectionHeading';
import { StackSection } from '../components/StackSection';
import VendorMatrix from '../components/sections/vendor-matrix';
import { Section } from '../components/ui/section';
import { WorkflowSection } from '../components/WorkflowSection';

export default function Carbon8Home() {
  const { t } = useTranslation();
  return (
    <>
      <SEO description="Full-stack apps in minutes on the VPS provider of your choice. Auth, billing, and AI-guardrails built-in, with automated backup, restore, scale, replication, and failover." />
      <Nav />
      <main>
        <Hero />
        <PillarsSection />
        <WorkflowSection />
        <StackSection />
        <VendorMatrix />
        <LogoStrip />
        <GrowthSection />
        <FAQSection />
        <Section tone="brand" className="pt-19 pb-15 text-center md:pt-26.5 md:pb-18.5">
          <SectionHeading size="closing" title={t('landing.cta.headline')} className="mb-8">
            {t('landing.cta.subheading')}
          </SectionHeading>
          <NewsletterSignup className="mx-auto" />
        </Section>
      </main>
      <Carbon8Footer />
    </>
  );
}
