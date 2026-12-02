package ua.forge.core.docs;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.lang.reflect.Method;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Keeps docs/UML.md honest: every class exists, inheritance/realization arrows match the code and every listed
 * public method exists. (Mermaid syntax itself is not validated here.)
 */
class UmlConsistencyTest {
    static final Path DOC = Path.of("..", "docs", "UML.md");
    static final Pattern CLASS = Pattern.compile("^\\s*class\\s+(\\w+)");
    static final Pattern METHOD = Pattern.compile("^\\s*\\+(\\w+)\\(");
    static final Pattern EXTENDS = Pattern.compile("^\\s*(\\w+)\\s+<\\|--\\s+(\\w+)\\s*$");
    static final Pattern IMPLEMENTS = Pattern.compile("^\\s*(\\w+)\\s+<\\|\\.\\.\\s+(\\w+)\\s*$");
    static final Pattern RELATION = Pattern.compile("^\\s*(\\w+)\\s+(?:\"[^\"]*\"\\s+)?(?:\\*--|o--|-->)\\s+(?:\"[^\"]*\"\\s+)?(\\w+)\\s*$");

    static Map<String, Class<?>> classesBySimpleName() throws IOException, ClassNotFoundException {
        Path root = Path.of("target", "classes");
        Map<String, Class<?>> map = new HashMap<>();
        try (Stream<Path> files = Files.walk(root)) {
            for (Path file : files.filter(p -> p.toString().endsWith(".class")).toList()) {
                String relative = root.relativize(file).toString().replace('/', '.').replace('\\', '.');
                String name = relative.substring(0, relative.length() - ".class".length());
                if (name.contains("$") || name.endsWith("package-info")) {
                    continue;
                }
                Class<?> type = Class.forName(name, false, UmlConsistencyTest.class.getClassLoader());
                map.putIfAbsent(type.getSimpleName(), type);
            }
        }
        return map;
    }

    static boolean hasMethod(Class<?> type, String name) {
        for (Method m : type.getMethods()) {
            if (m.getName().equals(name)) {
                return true;
            }
        }
        for (Method m : type.getDeclaredMethods()) {
            if (m.getName().equals(name) && java.lang.reflect.Modifier.isPublic(m.getModifiers())) {
                return true;
            }
        }
        return false;
    }

    @Test
    void diagramsMatchTheCode() throws Exception {
        Map<String, Class<?>> classes = classesBySimpleName();
        List<String> lines = Files.readAllLines(DOC);
        int diagrams = 0;
        int classCount = 0;
        int methodCount = 0;
        int arrowCount = 0;
        boolean inDiagram = false;
        String current = null;
        List<String> problems = new ArrayList<>();
        for (String line : lines) {
            if (line.startsWith("```mermaid")) {
                inDiagram = true;
                diagrams++;
                continue;
            }
            if (line.startsWith("```")) {
                inDiagram = false;
                current = null;
                continue;
            }
            if (!inDiagram) {
                continue;
            }
            Matcher m = CLASS.matcher(line);
            if (m.find()) {
                current = m.group(1);
                classCount++;
                if (!classes.containsKey(current)) {
                    problems.add("class not found in code: " + current);
                }
                continue;
            }
            m = METHOD.matcher(line);
            if (m.find() && current != null && classes.containsKey(current)) {
                methodCount++;
                if (!hasMethod(classes.get(current), m.group(1))) {
                    problems.add("method not found: " + current + "." + m.group(1));
                }
                continue;
            }
            m = EXTENDS.matcher(line);
            if (m.find()) {
                arrowCount++;
                check(classes, m.group(1), m.group(2), problems);
                continue;
            }
            m = IMPLEMENTS.matcher(line);
            if (m.find()) {
                arrowCount++;
                Class<?> parent = classes.get(m.group(1));
                if (parent != null && !parent.isInterface()) {
                    problems.add(m.group(1) + " is not an interface but is used with <|..");
                }
                check(classes, m.group(1), m.group(2), problems);
                continue;
            }
            m = RELATION.matcher(line);
            if (m.find()) {
                arrowCount++;
                for (String name : List.of(m.group(1), m.group(2))) {
                    if (!classes.containsKey(name)) {
                        problems.add("relation mentions unknown class " + name);
                    }
                }
            }
        }
        assertEquals(List.of(), problems);
        assertEquals(3, diagrams);
        assertTrue(classCount >= 45, "classes in diagrams: " + classCount);
        assertTrue(methodCount >= 25, "methods checked: " + methodCount);
        assertTrue(arrowCount >= 40, "relations checked: " + arrowCount);
    }

    private static void check(Map<String, Class<?>> classes, String parent, String child, List<String> problems) {
        Class<?> p = classes.get(parent);
        Class<?> c = classes.get(child);
        if (p == null || c == null) {
            problems.add("unknown class in " + parent + " / " + child);
        } else if (!p.isAssignableFrom(c) || p == c) {
            problems.add(child + " is not a subtype of " + parent);
        }
    }

    @Test
    void everyConcreteRuleAndComponentSubclassIsDiagrammed() throws Exception {
        String doc = Files.readString(DOC);
        Map<String, Class<?>> classes = classesBySimpleName();
        for (Class<?> type : classes.values()) {
            boolean rule = ua.forge.core.compatibility.CompatibilityRule.class.isAssignableFrom(type)
                    && !type.isInterface() && !java.lang.reflect.Modifier.isAbstract(type.getModifiers());
            boolean component = ua.forge.core.domain.Component.class.isAssignableFrom(type) && type != ua.forge.core.domain.Component.class;
            if (rule || component) {
                assertTrue(doc.contains("class " + type.getSimpleName() + "\n"), type.getSimpleName() + " is missing from docs/UML.md");
            }
        }
    }
}
