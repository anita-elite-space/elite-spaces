import type { Metadata } from 'next';
import { CONDUCT_VERSION } from '@elite/shared';

export const metadata: Metadata = { title: 'Code of Conduct' };

// DRAFT based on docs/product/elite-talent-business-rules.md section 21. Must be reviewed before launch.
// When this text changes, change CONDUCT_VERSION in @elite/shared so everyone accepts the new version.
export default function CodeOfConductPage() {
  return (
    <div className="container section legal" style={{ maxWidth: 820 }}>
      <div className="alert alert-warn" style={{ marginBottom: 20 }}>
        <strong>Draft – needs review before launch.</strong> Version {CONDUCT_VERSION}.
      </div>
      <h1>Elite Spaces – Code of Conduct</h1>
      <p className="muted">
        Elite Spaces brings customers, talent and studios together. Everyone must feel safe. This code applies to every customer,
        talent, studio owner and team member, on the platform and at every event. Safety comes before everything else.
      </p>

      <h2>Zero tolerance</h2>
      <p>The following lead to an immediate permanent ban, a hold on any payout, and a police complaint where needed:</p>
      <ul>
        <li>Sexual harassment, inappropriate touching, unwanted advances or comments</li>
        <li>Threats, violence, abuse or discrimination</li>
        <li>Recording or photographing anyone in changing areas, or without their consent</li>
        <li>Performing under the influence of alcohol or drugs (talent)</li>
        <li>Forcing talent to change their dress, performance or hours beyond what was agreed (customers)</li>
        <li>Fake identity, fake documents or fake reviews</li>
      </ul>

      <h2>Respect and safety at events</h2>
      <ul>
        <li>Treat everyone with respect: talent, guests, staff and our coordinators.</li>
        <li>Customers provide a private changing area or green room and drinking water for talent.</li>
        <li>Talent may bring a companion or manager; customers are told in advance.</li>
        <li>Talent may decline or leave any event where they feel unsafe, without penalty.</li>
        <li>For events ending after 10 PM, the customer provides a safe ride home for talent, or we arrange one.</li>
      </ul>

      <h2>Honest and on-platform</h2>
      <ul>
        <li>Give accurate details about yourself and your event.</li>
        <li>Keep all communication and payments on Elite Spaces. Do not share or ask for phone numbers, emails or social handles.</li>
        <li>Only upload your own photos and videos.</li>
      </ul>

      <h2>Reporting a problem</h2>
      <p>
        Use “🚩 Report a problem” on any profile, video, request or gig, or from My account. Safety reports are reviewed within
        1 hour, others within 24 hours. Your identity is kept confidential. In an emergency, call <strong>112</strong> first.
      </p>
      <p>
        During an investigation, the reported account may be suspended and payouts held. Every report and action is recorded.
      </p>
    </div>
  );
}
