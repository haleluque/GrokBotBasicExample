package com.example.todo;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/tasks")
public class TaskController {

    public record CreateTaskRequest(String title) {}

    public record UpdateTaskRequest(Boolean done) {}

    private final TaskService service;

    public TaskController(TaskService service) {
        this.service = service;
    }

    @GetMapping
    public ResponseEntity<List<Task>> list(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) Integer page,
            @RequestParam(required = false) Integer size) {
        if (status != null && !status.equals("open") && !status.equals("done")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "status must be open or done");
        }
        if (page != null && size == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "page requires size");
        }
        if (size != null && (size < 1 || size > 100)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "size must be between 1 and 100");
        }
        if (page != null && page < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "page must be >= 0");
        }

        List<Task> tasks = service.list();
        if ("open".equals(status)) {
            tasks = tasks.stream().filter(task -> !task.done()).toList();
        } else if ("done".equals(status)) {
            tasks = tasks.stream().filter(task -> task.done()).toList();
        }

        int total = tasks.size();
        if (size != null) {
            int pageIndex = page == null ? 0 : page;
            long offset = (long) pageIndex * size;
            tasks = tasks.stream().skip(offset).limit(size).toList();
        }

        return ResponseEntity.ok().header("X-Total-Count", Integer.toString(total)).body(tasks);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Task create(@RequestBody CreateTaskRequest request) {
        return service.create(requireTitle(request.title()));
    }

    @PutMapping("/{id}")
    public ResponseEntity<Task> updateTitle(@PathVariable long id, @RequestBody CreateTaskRequest request) {
        return ResponseEntity.of(service.rename(id, requireTitle(request.title())));
    }

    @PatchMapping("/pending")
    public ResponseEntity<Void> completePending(@RequestBody JsonNode body) {
        JsonNode done = body.get("done");
        if (done == null || !done.isBoolean() || !done.booleanValue()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "done must be true");
        }
        service.completePending();
        return ResponseEntity.noContent().build();
    }

    @PatchMapping("/{id}")
    public ResponseEntity<Task> update(@PathVariable long id, @RequestBody UpdateTaskRequest request) {
        if (request.done() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "done must not be null");
        }
        return ResponseEntity.of(service.setDone(id, request.done()));
    }

    @DeleteMapping("/completed")
    public ResponseEntity<Void> deleteCompleted() {
        service.deleteCompleted();
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable long id) {
        return service.delete(id) ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }

    private static String requireTitle(String title) {
        if (title == null || title.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "title must not be blank");
        }
        return title.strip();
    }
}
