# Warden WMS — Remaining Features (Deferred)

These features are specified in WMS_Technical_Specification 1.docx but not yet implemented.

## HIGH PRIORITY (next phase)
- [ ] Wave planning UI + backend (grouping orders for batch picking by zone)
- [ ] Shipment management (carrier selection, shipping labels, dispatch confirmation, shipments table)
- [ ] Batch/serial tracking search UI (search by batch_no or serial_no, show movement history)
- [ ] Stock reservation dedicated view (all Reserved stock linked to orders)

## MEDIUM PRIORITY
- [ ] Cycle count dedicated UI (currently just a task type, no supervisor trigger from inventory screen)
- [ ] Business rule engine configuration UI (FIFO rules, putaway rules, exception thresholds, low-stock alert levels)
- [ ] Path-optimized pick sequencing (nearest bin first)
- [ ] Configurable low-stock thresholds per SKU (currently hardcoded < 10)
- [ ] Multi-warehouse session scoping at login (user selects warehouse, session locked to it)
- [ ] Account lockout after N failed login attempts (admin-configurable)

## LOW PRIORITY (polish)
- [ ] Camera/barcode scanner SDK integration (replace text inputs with real scanner)
- [ ] Scale integration for pack screen (capture actual weight)
- [ ] Worker break/unavailable status
- [ ] Worker task history / completed tasks view
- [ ] Worker productivity stats (picks/hour, tasks/day)
- [ ] Supervisor notifications on exceptions (push/email)
- [ ] Photo proof capture on putaway/ship
- [ ] Batch operations (complete multiple items at once)
- [ ] PO matching screen (compare received vs PO lines, show match/mismatch)
- [ ] Allocation screen with manual bin selection (currently auto-only)
- [ ] Picking strategy selection (single order / batch / wave)

## SPEC SECTIONS NOT YET COVERED
- Section 5.3.3: Exception rules (short pick auto-backorder, wrong scan block, damaged zone routing)
- Section 5.4.3: Wave planning (batch orders by zone, generate wave pick tasks)
- Section 5.4.7: Shipment screen (carrier list, label print, dispatch confirmation → ERP)
- Section 5.4.8: Picking strategy configuration
- Section 5.1: Business Rule Engine (putaway rules, exception thresholds)
- Section 8: Stock Location Logic (4-level hierarchy display: Zone → Aisle → Rack → Bin)
