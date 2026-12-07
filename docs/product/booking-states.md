# Booking states
held -> awaiting_owner (owner approval spaces) or confirmed (instant book) -> completed
held -> cancelled (hold expired or payment failed)
confirmed -> cancelled -> refunded (per cancellation policy)
confirmed -> no_show

Hold length: 10 minutes. Slot size: 30 minutes.
