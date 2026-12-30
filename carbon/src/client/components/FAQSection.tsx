import { useTranslation } from 'react-i18next';
import { FadeIn } from './FadeIn';
import { SectionHeading } from './SectionHeading';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from './ui/accordion';
import { Section } from './ui/section';

// In the order in which people ask them.
const QUESTIONS = ['q1', 'q10', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8', 'q9', 'q11'] as const;

export function FAQSection() {
  const { t } = useTranslation();

  return (
    <Section id="faq" tone="pale" className="py-23 md:pt-33 md:pb-37.5">
      <FadeIn className="mb-8">
        <SectionHeading mark="black" title={t('landing.faq.headline')}>
          {t('landing.faq.subheading')}
        </SectionHeading>
      </FadeIn>

      <FadeIn className="mx-auto max-w-[45rem]">
        <Accordion className="gap-3 overflow-visible rounded-none border-0">
          {QUESTIONS.map((key) => (
            <AccordionItem
              key={key}
              value={key}
              className="glass rounded-[calc(var(--radius)*1.2)] not-last:border-b-0"
            >
              <AccordionTrigger className="px-4.5 py-4.5">
                {t(`landing.faq.${key}.question`)}
              </AccordionTrigger>
              <AccordionContent className="px-0.5">
                <p className="text-muted-foreground">{t(`landing.faq.${key}.answer`)}</p>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </FadeIn>
    </Section>
  );
}
