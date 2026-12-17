package com.example.todo;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.BEFORE_EACH_TEST_METHOD)
class TaskControllerTest {

    @Autowired
    private MockMvc mvc;

    private void createTask(String title) throws Exception {
        mvc.perform(post("/api/tasks")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"" + title + "\"}"))
            .andExpect(status().isCreated());
    }

    @Test
    void listIsEmptyAtStart() throws Exception {
        mvc.perform(get("/api/tasks"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void createReturnsTheNewTask() throws Exception {
        mvc.perform(post("/api/tasks")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"Escribir tests\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.id").value(1))
            .andExpect(jsonPath("$.title").value("Escribir tests"))
            .andExpect(jsonPath("$.done").value(false));
    }

    private void assertCreateRejected(String body) throws Exception {
        mvc.perform(post("/api/tasks")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
            .andExpect(status().isBadRequest());
        mvc.perform(get("/api/tasks")).andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void createRejectsEmptyTitle() throws Exception {
        assertCreateRejected("{\"title\":\"\"}");
    }

    @Test
    void createRejectsBlankTitle() throws Exception {
        assertCreateRejected("{\"title\":\"   \\t \"}");
    }

    @Test
    void createRejectsNullTitle() throws Exception {
        assertCreateRejected("{\"title\":null}");
    }

    @Test
    void createRejectsMissingTitle() throws Exception {
        assertCreateRejected("{}");
    }

    @Test
    void createTrimsSurroundingWhitespace() throws Exception {
        mvc.perform(post("/api/tasks")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"  Escribir tests \\t\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.title").value("Escribir tests"));
        mvc.perform(get("/api/tasks")).andExpect(jsonPath("$[0].title").value("Escribir tests"));
    }

    @Test
    void listReturnsTasksInCreationOrder() throws Exception {
        createTask("primera");
        createTask("segunda");

        mvc.perform(get("/api/tasks"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].title").value("primera"))
            .andExpect(jsonPath("$[1].title").value("segunda"));
    }

    @Test
    void patchMarksTaskAsDone() throws Exception {
        createTask("hacer algo");

        mvc.perform(patch("/api/tasks/1")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"done\":true}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.done").value(true));
    }

    @Test
    void patchUnknownTaskIsNotFound() throws Exception {
        mvc.perform(patch("/api/tasks/99")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"done\":true}"))
            .andExpect(status().isNotFound());
    }

    @Test
    void deleteRemovesTheTask() throws Exception {
        createTask("borrame");

        mvc.perform(delete("/api/tasks/1")).andExpect(status().isNoContent());
        mvc.perform(get("/api/tasks")).andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void deleteUnknownTaskIsNotFound() throws Exception {
        mvc.perform(delete("/api/tasks/99")).andExpect(status().isNotFound());
    }

    private void markDone(long id) throws Exception {
        mvc.perform(patch("/api/tasks/" + id)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"done\":true}"))
            .andExpect(status().isOk());
    }

    @Test
    void listFiltersOpenTasks() throws Exception {
        createTask("abierta");
        createTask("hecha");
        createTask("otra abierta");
        markDone(2);

        mvc.perform(get("/api/tasks").param("status", "open"))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "2"))
            .andExpect(header().doesNotExist("X-Page"))
            .andExpect(header().doesNotExist("X-Page-Size"))
            .andExpect(jsonPath("$.length()").value(2))
            .andExpect(jsonPath("$[0].id").value(1))
            .andExpect(jsonPath("$[0].title").value("abierta"))
            .andExpect(jsonPath("$[0].done").value(false))
            .andExpect(jsonPath("$[0].createdAt").exists())
            .andExpect(jsonPath("$[1].id").value(3))
            .andExpect(jsonPath("$[1].title").value("otra abierta"))
            .andExpect(jsonPath("$[1].done").value(false));
    }

    @Test
    void listFiltersDoneTasks() throws Exception {
        createTask("abierta");
        createTask("hecha");
        markDone(2);

        mvc.perform(get("/api/tasks").param("status", "done"))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "1"))
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].id").value(2))
            .andExpect(jsonPath("$[0].title").value("hecha"))
            .andExpect(jsonPath("$[0].done").value(true))
            .andExpect(jsonPath("$[0].createdAt").exists());
    }

    @Test
    void listPaginatesAfterFiltering() throws Exception {
        createTask("a");
        createTask("b");
        createTask("c");
        createTask("d");
        markDone(2);
        markDone(4);

        mvc.perform(get("/api/tasks").param("status", "open").param("size", "1"))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "2"))
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].id").value(1))
            .andExpect(jsonPath("$[0].title").value("a"))
            .andExpect(jsonPath("$[0].done").value(false));

        mvc.perform(get("/api/tasks").param("status", "open").param("page", "1").param("size", "1"))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "2"))
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].id").value(3))
            .andExpect(jsonPath("$[0].title").value("c"));
    }

    @Test
    void listPagePastEndReturnsEmptyPage() throws Exception {
        createTask("solo");

        mvc.perform(get("/api/tasks").param("page", "3").param("size", "10"))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "1"))
            .andExpect(jsonPath("$.length()").value(0));

        mvc.perform(get("/api/tasks").param("page", "2147483647").param("size", "100"))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "1"))
            .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void listRejectsOutOfRangeSizeAndPageWithoutSizeAndNegativePage() throws Exception {
        mvc.perform(get("/api/tasks").param("size", "0")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/tasks").param("size", "101")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/tasks").param("page", "0")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/tasks").param("page", "-1").param("size", "10")).andExpect(status().isBadRequest());

        mvc.perform(get("/api/tasks").param("size", "1"))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "0"))
            .andExpect(jsonPath("$.length()").value(0));
        mvc.perform(get("/api/tasks").param("size", "100"))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "0"))
            .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void listRejectsInvalidStatus() throws Exception {
        createTask("queda");

        mvc.perform(get("/api/tasks").param("status", "all")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/tasks").param("status", "")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/tasks").param("status", "OPEN")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/tasks").param("status", " ")).andExpect(status().isBadRequest());

        mvc.perform(get("/api/tasks"))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "1"))
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].title").value("queda"));
    }
}
