# Service and employee schedules

## Outcome
- Remove business-wide working hours from Settings.
- Give each service its own weekly booking schedule.
- Let an employee's custom schedule override that service schedule exactly.
- Remove “Anyone”; when a service has no employees, use its own schedule directly.

## Implementation
- Add a `working_hours` schedule to services, preserving current business hours as the initial value for existing services.
- Add the weekly schedule editor to each service form, above employee schedules.
- Save normalized 24-hour `HH:mm` values without timezone conversion.
- Generate public booking dates and slots from the selected employee schedule when enabled; otherwise use the selected service schedule.
- Remove the Working hours section and related save behavior from Settings.
- Verify saved service and employee times survive reopening and produce matching public booking slots.
