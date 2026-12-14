package ua.forge.core.docs;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.io.InputStream;
import java.lang.reflect.Constructor;
import java.lang.reflect.Field;
import java.lang.reflect.GenericArrayType;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.lang.reflect.ParameterizedType;
import java.lang.reflect.RecordComponent;
import java.lang.reflect.Type;
import java.lang.reflect.TypeVariable;
import java.lang.reflect.WildcardType;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Keeps src/test/resources/UML.md honest. Checked: every class exists; {@code <|--}/{@code <|..} arrows are real inheritance or
 * realization; {@code *--}, {@code o--} and {@code -->} arrows are backed by a field, record component, constructor or
 * method signature (and, for {@code -->} only, by use inside the class body); listed methods exist with the same
 * parameter and result types (compared by simple type name); every concrete rule and Component subclass is diagrammed.
 * Not checked: multiplicities, arrow direction semantics, static markers and Mermaid syntax.
 */
class UmlConsistencyTest {
    static final Path DOC = Path.of("src", "test", "resources", "UML.md");
    static final Pattern CLASS = Pattern.compile("^\\s*class\\s+(\\w+)");
    static final Pattern METHOD = Pattern.compile("^\\s*\\+(\\w+)\\(([^)]*)\\)\\s*(\\S*)\\s*$");
    static final Pattern EXTENDS = Pattern.compile("^\\s*(\\w+)\\s+<\\|--\\s+(\\w+)\\s*$");
    static final Pattern IMPLEMENTS = Pattern.compile("^\\s*(\\w+)\\s+<\\|\\.\\.\\s+(\\w+)\\s*$");
    static final Pattern RELATION = Pattern.compile("^\\s*(\\w+)\\s+(?:\"[^\"]*\"\\s+)?(\\*--|o--|-->|\\.\\.>)\\s+(?:\"[^\"]*\"\\s+)?(\\w+)(?:\\s*:.*)?$");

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

    /** Simple names of every type that appears in fields, record components, constructors and method signatures. */
    static Set<String> signatureTypes(Class<?> type) {
        Set<String> names = new HashSet<>();
        for (Field f : type.getDeclaredFields()) {
            collect(f.getGenericType(), names);
        }
        if (type.isRecord()) {
            for (RecordComponent c : type.getRecordComponents()) {
                collect(c.getGenericType(), names);
            }
        }
        for (Constructor<?> c : type.getDeclaredConstructors()) {
            for (Type t : c.getGenericParameterTypes()) {
                collect(t, names);
            }
        }
        for (Method m : type.getDeclaredMethods()) {
            collect(m.getGenericReturnType(), names);
            for (Type t : m.getGenericParameterTypes()) {
                collect(t, names);
            }
        }
        return names;
    }

    static void collect(Type t, Set<String> out) {
        if (t instanceof Class<?> c) {
            if (c.isArray()) {
                collect(c.getComponentType(), out);
            } else {
                out.add(c.getSimpleName());
            }
        } else if (t instanceof ParameterizedType p) {
            collect(p.getRawType(), out);
            for (Type a : p.getActualTypeArguments()) {
                collect(a, out);
            }
        } else if (t instanceof GenericArrayType g) {
            collect(g.getGenericComponentType(), out);
        } else if (t instanceof WildcardType w) {
            for (Type b : w.getUpperBounds()) {
                collect(b, out);
            }
        } else if (t instanceof TypeVariable<?> v) {
            for (Type b : v.getBounds()) {
                collect(b, out);
            }
        }
    }

    static boolean usedInBytecode(Class<?> user, Class<?> used) throws IOException {
        String resource = user.getName().replace('.', '/') + ".class";
        try (InputStream in = user.getClassLoader().getResourceAsStream(resource)) {
            if (in == null) {
                return false;
            }
            String constantPool = new String(in.readAllBytes(), StandardCharsets.ISO_8859_1);
            return constantPool.contains(used.getName().replace('.', '/'));
        }
    }

    static boolean sameSimpleName(Class<?> actual, String documented) {
        return actual.getSimpleName().equals(documented) || actual.getTypeName().endsWith("." + documented);
    }

    /** A documented method matches when some public method has this name, parameter count/types and result type. */
    static boolean methodMatches(Class<?> type, String name, String params, String result) {
        List<String> documented = params.isBlank() ? List.of() : List.of(params.split("\\s*,\\s*"));
        List<Method> candidates = new ArrayList<>();
        for (Method m : type.getMethods()) {
            candidates.add(m);
        }
        for (Method m : type.getDeclaredMethods()) {
            if (Modifier.isPublic(m.getModifiers())) {
                candidates.add(m);
            }
        }
        for (Method m : candidates) {
            if (!m.getName().equals(name) || m.getParameterCount() != documented.size()) {
                continue;
            }
            boolean ok = result.isBlank() || sameSimpleName(m.getReturnType(), result);
            for (int i = 0; ok && i < documented.size(); i++) {
                ok = sameSimpleName(m.getParameterTypes()[i], documented.get(i).strip());
            }
            if (ok) {
                return true;
            }
        }
        return false;
    }

    @Test
    void diagramsMatchTheCode() throws Exception {
        Map<String, Class<?>> classes = classesBySimpleName();
        List<String> problems = new ArrayList<>();
        int diagrams = 0, classCount = 0, methodCount = 0, inheritance = 0, usage = 0;
        boolean inDiagram = false;
        String current = null;
        for (String line : Files.readAllLines(DOC)) {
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
                if (!methodMatches(classes.get(current), m.group(1), m.group(2), m.group(3))) {
                    problems.add("method not found with these types: " + current + "." + m.group(1) + "(" + m.group(2) + ") " + m.group(3));
                }
                continue;
            }
            m = EXTENDS.matcher(line);
            if (m.find()) {
                inheritance++;
                checkSubtype(classes, m.group(1), m.group(2), false, problems);
                continue;
            }
            m = IMPLEMENTS.matcher(line);
            if (m.find()) {
                inheritance++;
                checkSubtype(classes, m.group(1), m.group(2), true, problems);
                continue;
            }
            m = RELATION.matcher(line);
            if (m.find()) {
                usage++;
                checkRelation(classes, m.group(1), m.group(2), m.group(3), problems);
            }
        }
        assertEquals(List.of(), problems);
        assertEquals(4, diagrams);
        assertTrue(classCount >= 54, "classes in diagrams: " + classCount);
        assertTrue(methodCount >= 30, "methods checked: " + methodCount);
        assertTrue(inheritance >= 20, "inheritance arrows checked: " + inheritance);
        assertTrue(usage >= 25, "usage arrows checked: " + usage);
    }

    private static void checkSubtype(Map<String, Class<?>> classes, String parent, String child, boolean interfaceExpected, List<String> problems) {
        Class<?> p = classes.get(parent);
        Class<?> c = classes.get(child);
        if (p == null || c == null) {
            problems.add("unknown class in " + parent + " / " + child);
            return;
        }
        if (!p.isAssignableFrom(c) || p == c) {
            problems.add(child + " is not a subtype of " + parent);
        }
        if (interfaceExpected && !p.isInterface()) {
            problems.add(parent + " is not an interface but is used with <|..");
        }
    }

    private static void checkRelation(Map<String, Class<?>> classes, String from, String arrow, String to, List<String> problems) throws IOException {
        Class<?> a = classes.get(from);
        Class<?> b = classes.get(to);
        if (a == null || b == null) {
            problems.add("relation mentions unknown class " + from + " / " + to);
            return;
        }
        if (arrow.equals("..>")) {
            return; // logical dependency (e.g. reference by id): nothing to see in the types
        }
        boolean inSignature = signatureTypes(a).contains(to);
        boolean inBody = arrow.equals("-->") && usedInBytecode(a, b);
        if (!inSignature && !inBody) {
            problems.add(from + " " + arrow + " " + to + " is not backed by a field, signature" + (arrow.equals("-->") ? " or use in the class" : ""));
        }
    }

    @Test
    void everyConcreteRuleAndComponentSubclassIsDiagrammed() throws Exception {
        String doc = Files.readString(DOC);
        for (Class<?> type : classesBySimpleName().values()) {
            boolean rule = ua.forge.core.compatibility.CompatibilityRule.class.isAssignableFrom(type)
                    && !type.isInterface() && !Modifier.isAbstract(type.getModifiers());
            boolean component = ua.forge.core.domain.Component.class.isAssignableFrom(type) && type != ua.forge.core.domain.Component.class;
            if (rule || component) {
                assertTrue(doc.contains("class " + type.getSimpleName() + "\n"), type.getSimpleName() + " is missing from src/test/resources/UML.md");
            }
        }
    }
}
