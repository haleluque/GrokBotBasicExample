package com.example.todo;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentSkipListMap;
import java.util.concurrent.atomic.AtomicLong;
import org.springframework.stereotype.Service;

@Service
public class TaskService {

    private final Map<Long, Task> tasks = new ConcurrentSkipListMap<>();
    private final AtomicLong nextId = new AtomicLong(1);
    private final Clock clock = Clock.systemUTC();

    public List<Task> list() {
        return List.copyOf(tasks.values());
    }

    public Task create(String title) {
        Task task = new Task(nextId.getAndIncrement(), title, false, Instant.now(clock));
        tasks.put(task.id(), task);
        return task;
    }

    public Optional<Task> setDone(long id, boolean done) {
        return Optional.ofNullable(tasks.computeIfPresent(id, (key, task) -> task.withDone(done)));
    }

    public Optional<Task> rename(long id, String title) {
        return Optional.ofNullable(tasks.computeIfPresent(id, (key, task) -> task.withTitle(title)));
    }

    public boolean delete(long id) {
        return tasks.remove(id) != null;
    }

    public void deleteCompleted() {
        tasks.entrySet().removeIf(entry -> entry.getValue().done());
    }

    public void completePending() {
        tasks.replaceAll((id, task) -> task.done() ? task : task.withDone(true));
    }
}
