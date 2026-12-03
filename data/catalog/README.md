# Curated offline catalog

This catalog contains 61 retail models and variants across the eight FORGE categories. Each record links to the manufacturer's specifications or model-family reference. The exact SKU is included where the document identifies it. Omitted fields represent unknown specifications, when a manufacturer source does not establish them.

### Motherboard BIOS and memory

`maxMemoryGb` records the maximum documented by ASUS for the specific model. Reaching it depends on processor, BIOS and DIMM configuration. `supportedCpuIds` records the catalog CPUs listed for all BIOS versions or for the table’s stated BIOS baseline. Four models have BIOS 0602 as their catalog baseline, so verify their installed BIOS before treating the catalog result as a hardware guarantee. CPUs requiring a later BIOS remain outside the list and trigger a warning when the BIOS version is unknown.

| Board | Memory limit | BIOS baseline | Ryzen 7 7800X3D since | Ryzen 5 9600X since | ASUS |
|---|---:|---|---|---|---|
| ASUS ROG STRIX B650E-E GAMING WIFI | 192 GB | all | 1409 | all | [Specs](https://rog.asus.com/us/motherboards/rog-strix/rog-strix-b650e-e-gaming-wifi-model/spec/) · [CPU support](https://www.asus.com/us/supportonly/rog%20strix%20b650e-e%20gaming%20wifi/helpdesk_cpu/) |
| ASUS ROG STRIX B650E-F GAMING WIFI | 192 GB | 0602 | 1409 | 2613 | [Specs](https://rog.asus.com/us/motherboards/rog-strix/rog-strix-b650e-f-gaming-wifi-model/spec/) · [CPU support](https://www.asus.com/us/supportonly/rog%20strix%20b650e-f%20gaming%20wifi/helpdesk_cpu/) |
| ASUS ROG STRIX B650-A GAMING WIFI | 192 GB | 0602 | 1409 | 2613 | [Specs](https://rog.asus.com/us/motherboards/rog-strix/rog-strix-b650-a-gaming-wifi-model/spec/) · [CPU support](https://www.asus.com/us/supportonly/rog%20strix%20b650-a%20gaming%20wifi/helpdesk_cpu/) |
| ASUS ROG STRIX B650E-I GAMING WIFI | 96 GB | all | 1409 | all | [Specs](https://rog.asus.com/us/motherboards/rog-strix/rog-strix-b650e-i-gaming-wifi-model/spec/) · [CPU support](https://www.asus.com/us/supportonly/rog%20strix%20b650e-i%20gaming%20wifi/helpdesk_cpu/) |
| ASUS TUF GAMING B650-PLUS WIFI | 256 GB | all | 1409 | all | [Specs](https://www.asus.com/us/motherboards-components/motherboards/tuf-gaming/tuf-gaming-b650-plus-wifi/techspec/) · [CPU support](https://www.asus.com/us/supportonly/tuf%20gaming%20b650-plus%20wifi/helpdesk_cpu/) |
| ASUS TUF GAMING B650-PLUS | 256 GB | all | 1409 | all | [Specs](https://www.asus.com/motherboards-components/motherboards/tuf-gaming/tuf-gaming-b650-plus/techspec/) · [CPU support](https://www.asus.com/us/supportonly/tuf%20gaming%20b650-plus/helpdesk_cpu/) |
| ASUS TUF GAMING B650M-PLUS WIFI | 256 GB | 0602 | 1409 | 2613 | [Specs](https://www.asus.com/us/motherboards-components/motherboards/tuf-gaming/tuf-gaming-b650m-plus-wifi/techspec/) · [CPU support](https://www.asus.com/us/supportonly/tuf%20gaming%20b650m-plus%20wifi/helpdesk_cpu/) |
| ASUS TUF GAMING B650M-PLUS | 256 GB | 0602 | 1409 | 2613 | [Specs](https://www.asus.com/motherboards-components/motherboards/tuf-gaming/tuf-gaming-b650m-plus/techspec/) · [CPU support](https://www.asus.com/us/supportonly/tuf%20gaming%20b650m-plus/helpdesk_cpu/) |


Case GPU lengths and cooler heights reflect the listed configuration. For Fractal North Mesh the 170 mm cooler limit assumes the side bracket is absent; the limit is 145 mm with that bracket in the upper or middle position. Radiator and bracket installation can reduce the available clearance. Radiator entries indicate mounting formats; check the manufacturer's fitting restrictions for a specific radiator and component combination. PSU connector counts use the direct cables listed by the manufacturer. Packaged prices are maintained separately in `data/prices/prices.csv`.

The application seeds a new data directory from this catalog. Existing files are preserved. For a profile that already contains the demo catalog, import the curated file explicitly or use a clean preview profile.

For the demo motherboard ASUS TUF GAMING B650-PLUS WIFI, the [ASUS CPU support list](https://www.asus.com/us/supportonly/tuf%20gaming%20b650-plus%20wifi/helpdesk_cpu/) marks the Ryzen 5 7500F, 7600, 7600X and 9600X, Ryzen 7 7700 and 7700X, and Ryzen 9 7900X supported by all BIOS versions. The Ryzen 7 7800X3D requires BIOS 1409 or newer and remains outside the all-versions list. The [board specifications](https://www.asus.com/us/motherboards-components/motherboards/tuf-gaming/tuf-gaming-b650-plus-wifi/techspec/) rate it for up to 256 GB with supported firmware, CPUs and DIMMs.
