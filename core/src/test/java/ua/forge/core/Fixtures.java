package ua.forge.core;

import ua.forge.core.domain.*;

import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Synthetic test fixtures. Ids start with "t-" and records are UNVERIFIED: they model realistic shapes,
 * not real product specifications.
 */
public final class Fixtures {
    private Fixtures() {
    }

    public static Processor cpuAm5() {
        return cpu("t-cpu-am5", "AM5", Set.of(MemoryType.DDR5), 105, true);
    }

    public static Processor cpuLga1700() {
        return cpu("t-cpu-lga1700", "LGA1700", Set.of(MemoryType.DDR4, MemoryType.DDR5), 125, false);
    }

    public static Processor cpu(String id, String socket, Set<MemoryType> memory, Integer tdp, Boolean igpu) {
        return new Processor(id, "Test CPU " + id, "TestVendor", null, null, null, socket, 8, 16, 5.0, tdp, memory, igpu, null, null);
    }

    public static Motherboard boardAm5() {
        return board("t-mb-am5", "AM5", FormFactor.ATX, MemoryType.DDR5, Set.of("t-cpu-am5"));
    }

    public static Motherboard boardLga1700() {
        return board("t-mb-lga1700", "LGA1700", FormFactor.ATX, MemoryType.DDR5, null);
    }

    public static Motherboard board(String id, String socket, FormFactor ff, MemoryType mem, Set<String> cpus) {
        return new Motherboard(id, "Test board " + id, "TestVendor", null, null, null, socket, "X", ff, mem,
                4, 192, 2, 4, 0, cpus);
    }

    public static Memory ddr5Kit() {
        return memory("t-ram-ddr5", MemoryType.DDR5, 2, 16);
    }

    public static Memory memory(String id, MemoryType type, Integer modules, Integer gb) {
        return new Memory(id, "Test RAM " + id, "TestVendor", null, null, null, type, modules, gb, 6000);
    }

    public static GraphicsCard gpu(String id, Integer length, Integer power, Map<PowerConnector, Integer> connectors) {
        return new GraphicsCard(id, "Test GPU " + id, "TestVendor", null, null, null, "TGPU", 12, length, power, connectors);
    }

    public static GraphicsCard gpuMid() {
        return gpu("t-gpu-mid", 300, 220, Map.of(PowerConnector.PCIE_8PIN, 2));
    }

    public static Storage nvme(String id) {
        return new Storage(id, "Test NVMe " + id, "TestVendor", null, null, null, StorageInterface.NVME_M2, 1000);
    }

    public static Storage sata(String id) {
        return new Storage(id, "Test SATA " + id, "TestVendor", null, null, null, StorageInterface.SATA_25, 1000);
    }

    public static PowerSupply psu(String id, Integer watts, Map<PowerConnector, Integer> connectors) {
        return new PowerSupply(id, "Test PSU " + id, "TestVendor", null, null, null, watts, PsuFormFactor.ATX, "80+ Gold", connectors);
    }

    public static PowerSupply psu750() {
        return psu("t-psu-750", 750, Map.of(PowerConnector.PCIE_8PIN, 4));
    }

    public static ComputerCase caseAtx() {
        return pcCase("t-case-atx", Set.of(FormFactor.ATX, FormFactor.MICRO_ATX, FormFactor.MINI_ITX), 330, 165, Set.of(240, 360));
    }

    public static ComputerCase pcCase(String id, Set<FormFactor> boards, Integer gpuMax, Integer coolerMax, Set<Integer> radiators) {
        return new ComputerCase(id, "Test case " + id, "TestVendor", null, null, null, boards, Set.of(PsuFormFactor.ATX),
                gpuMax, coolerMax, radiators);
    }

    public static Cooler airCooler(String id, Integer height, Set<String> sockets) {
        return new Cooler(id, "Test cooler " + id, "TestVendor", null, null, null, CoolerType.AIR, sockets, height, null);
    }

    /** A complete, compatible AM5 build. */
    public static List<Component> compatibleAm5Parts() {
        return List.of(cpuAm5(), boardAm5(), ddr5Kit(), gpuMid(), nvme("t-ssd-1"), psu750(), caseAtx(),
                airCooler("t-cooler", 155, Set.of("AM5", "LGA1700")));
    }

    public static List<Component> catalog() {
        return List.of(cpuAm5(), cpuLga1700(), boardAm5(), boardLga1700(), ddr5Kit(),
                memory("t-ram-ddr4", MemoryType.DDR4, 2, 16), gpuMid(),
                gpu("t-gpu-long", 360, 320, Map.of(PowerConnector.PCIE_12V_2X6, 1)), nvme("t-ssd-1"), sata("t-ssd-sata"),
                psu750(), psu("t-psu-450", 450, Map.of(PowerConnector.PCIE_8PIN, 1)), caseAtx(),
                pcCase("t-case-itx", Set.of(FormFactor.MINI_ITX), 300, 70, Set.of()),
                airCooler("t-cooler", 155, Set.of("AM5", "LGA1700")));
    }
}
