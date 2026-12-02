# Curated offline catalog

This catalog contains 61 retail models and variants across the eight FORGE categories. Each record links to the manufacturer's specifications or model-family reference. The exact SKU is included where the document identifies it. Omitted fields represent unknown specifications, including BIOS compatibility for a particular CPU and the maximum memory capacity when the platform or firmware changes the advertised limit.

Case GPU lengths and cooler heights reflect the listed configuration. For Fractal North Mesh the 170 mm cooler limit assumes the side bracket is absent; the limit is 145 mm with that bracket in the upper or middle position. Radiator and bracket installation can reduce the available clearance. Radiator entries indicate mounting formats; check the manufacturer's fitting restrictions for a specific radiator and component combination. PSU connector counts use the direct cables listed by the manufacturer. Packaged prices are maintained separately in `data/prices/prices.csv`.

The application seeds a new data directory from this catalog. Existing files are preserved. For a profile that already contains the demo catalog, import the curated file explicitly or use a clean preview profile.

For the demo motherboard ASUS TUF GAMING B650-PLUS WIFI, the [ASUS CPU support list](https://www.asus.com/us/supportonly/tuf%20gaming%20b650-plus%20wifi/helpdesk_cpu/) marks the Ryzen 5 7600, Ryzen 5 7600X and Ryzen 9 7900X supported by all BIOS versions. Other processors can require a newer BIOS. The [board specifications](https://www.asus.com/us/motherboards-components/motherboards/tuf-gaming/tuf-gaming-b650-plus-wifi/techspec/) rate it for up to 256 GB with supported firmware, CPUs and DIMMs.
