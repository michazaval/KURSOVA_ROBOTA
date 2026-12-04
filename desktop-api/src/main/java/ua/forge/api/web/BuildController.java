package ua.forge.api.web;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import ua.forge.api.dto.Dtos.*;
import ua.forge.api.service.BuildService;
import ua.forge.core.catalog.NotFoundException;
import ua.forge.core.compatibility.CompatibilityReport;
import ua.forge.core.domain.PCBuild;
import ua.forge.core.domain.ValidationException;

import ua.forge.core.price.BudgetEvaluation;

import ua.forge.core.upgrade.UpgradeResult;

import java.math.BigDecimal;
import java.util.List;

/** Build CRUD, item editing with optional optimistic locking, compatibility and JSON import/export. */
@RestController
@RequestMapping("/api/v1/builds")
public class BuildController {
    private final BuildService service;

    public BuildController(BuildService service) {
        this.service = service;
    }

    @GetMapping
    public List<BuildSummary> list() {
        return service.list().stream().map(BuildSummary::of).toList();
    }

    @PostMapping
    public ResponseEntity<BuildView> create(@RequestBody CreateBuildRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(view(service.create(require(request).name())));
    }

    @GetMapping("/{id}")
    public BuildView get(@PathVariable String id) {
        return view(service.get(id));
    }

    @PatchMapping("/{id}")
    public BuildView rename(@PathVariable String id, @RequestBody RenameBuildRequest request) {
        return view(service.rename(id, require(request).name(), request.expectedRevision()));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable String id) {
        if (!service.delete(id)) {
            throw new NotFoundException("Build", id);
        }
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/duplicate")
    public ResponseEntity<BuildView> duplicate(@PathVariable String id, @RequestBody(required = false) DuplicateBuildRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(view(service.duplicate(id, request == null ? null : request.name())));
    }

    @PostMapping("/{id}/items")
    public BuildView addItem(@PathVariable String id, @RequestBody AddItemRequest request) {
        require(request);
        if (request.replaceComponentId() != null) {
            if (request.expectedRevision() == null || request.quantity() != null) {
                throw new ValidationException("replacement requires expectedRevision and keeps the existing quantity");
            }
            return view(service.replaceItem(id, request.replaceComponentId(), request.componentId(),
                    request.restoredManualPrice(), request.expectedRevision()));
        }
        if (request.restoredManualPrice() != null) {
            throw new ValidationException("restoredManualPrice requires replaceComponentId");
        }
        int quantity = request.quantity() == null ? 1 : request.quantity();
        return view(service.addItem(id, request.componentId(), quantity, request.expectedRevision()));
    }

    @PutMapping("/{id}/items/{componentId}")
    public BuildView setQuantity(@PathVariable String id, @PathVariable String componentId, @RequestBody SetQuantityRequest request) {
        if (require(request).quantity() == null) {
            throw new ValidationException("quantity is required");
        }
        return view(service.setQuantity(id, componentId, request.quantity(), request.expectedRevision()));
    }

    @DeleteMapping("/{id}/items/{componentId}")
    public BuildView removeItem(@PathVariable String id, @PathVariable String componentId,
                                @RequestParam(required = false) Long expectedRevision) {
        return view(service.removeItem(id, componentId, expectedRevision));
    }

    /** Stores a user-entered unit price (UAH) for a component of the build; labeled manual with entry time. */
    @PutMapping("/{id}/manual-prices/{componentId}")
    public BuildView setManualPrice(@PathVariable String id, @PathVariable String componentId,
                                    @RequestBody ManualPriceRequest request) {
        require(request);
        return view(service.setManualPrice(id, componentId, request.priceUah(), request.expectedRevision()));
    }

    @DeleteMapping("/{id}/manual-prices/{componentId}")
    public BuildView clearManualPrice(@PathVariable String id, @PathVariable String componentId,
                                      @RequestParam(required = false) Long expectedRevision) {
        return view(service.clearManualPrice(id, componentId, expectedRevision));
    }

    /** FR09 budget fit over known prices only: FITS / OVER / UNKNOWN with price provenance per line. */
    @GetMapping("/{id}/budget")
    public BudgetEvaluation budget(@PathVariable String id, @RequestParam BigDecimal budgetUah) {
        return service.budget(id, budgetUah);
    }

    /** FR14: up to three single-part upgrades with known prices, each revalidated; the build is not changed. */
    @PostMapping("/{id}/upgrades")
    public UpgradeResult upgrades(@PathVariable String id, @RequestBody(required = false) UpgradeRequest request) {
        return service.upgrades(id, request == null ? null : request.extraBudgetUah());
    }

    @GetMapping("/{id}/compatibility")
    public CompatibilityReport compatibility(@PathVariable String id) {
        return service.check(service.get(id));
    }

    @GetMapping(value = "/{id}/export", produces = MediaType.APPLICATION_JSON_VALUE)
    public byte[] export(@PathVariable String id) {
        return service.export(id);
    }

    @PostMapping(value = "/import", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<BuildView> importBuild(@RequestBody byte[] body) {
        return ResponseEntity.status(HttpStatus.CREATED).body(view(service.importBuild(body)));
    }

    private BuildView view(PCBuild build) {
        return new BuildView(build, service.check(build));
    }

    private static <T> T require(T request) {
        if (request == null) {
            throw new ValidationException("request body is required");
        }
        return request;
    }
}
