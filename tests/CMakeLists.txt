# SoundBuddy tests, run by ctest : see the *-debug test presets, or the windows-test workflow.
#
# Each test is a program linked to the tests' core library : the app's core sources (cmake/SoundBuddyCore.cmake)
# compiled with tests/support/version.h, so that tests use their own data directory, registry values and locks.

get_filename_component(TOOLCHAIN_BIN_DIR ${CMAKE_CXX_COMPILER} DIRECTORY)

###############
# Tested core #
###############

add_library(soundbuddy_tested_core STATIC)
soundbuddy_add_core(soundbuddy_tested_core PUBLIC)

# first : version.h of the tests
target_include_directories(soundbuddy_tested_core BEFORE PUBLIC ${CMAKE_CURRENT_SOURCE_DIR}/support)

#########
# Tests #
#########

# test "name", built from <name>_test.cpp and SOURCES, linked to LIBRARIES, run with ARGS; LABELS tag it (as "network")
function(soundbuddy_test name)
    cmake_parse_arguments(TEST "" "" "SOURCES;LIBRARIES;LABELS;ARGS" ${ARGN})

    add_executable(test_${name} ${name}_test.cpp ${TEST_SOURCES})
    target_link_libraries(test_${name} PRIVATE soundbuddy_tested_core ${TEST_LIBRARIES})

    # out of the app directory, which is packaged
    set_target_properties(test_${name} PROPERTIES RUNTIME_OUTPUT_DIRECTORY ${CMAKE_CURRENT_BINARY_DIR})

    add_test(NAME ${name} COMMAND test_${name} ${TEST_ARGS})

    # toolchain libraries (libc++) lie next to the compiler
    if(WIN32)
        set_tests_properties(${name} PROPERTIES ENVIRONMENT_MODIFICATION "PATH=path_list_prepend:${TOOLCHAIN_BIN_DIR}")
    endif()

    if(TEST_LABELS)
        set_tests_properties(${name} PROPERTIES LABELS "${TEST_LABELS}")
    endif()
endfunction()

soundbuddy_test(timestamps)
soundbuddy_test(hash)
soundbuddy_test(compression)
soundbuddy_test(json)
soundbuddy_test(logs)
soundbuddy_test(platform)
soundbuddy_test(upload)
soundbuddy_test(session)
soundbuddy_test(browser_login)
soundbuddy_test(i18n)
# import of the settings of previous versions, as QSettings stored them : in the registry on Windows, the preferences on macOS
soundbuddy_test(settings)
soundbuddy_test(shout)
soundbuddy_test(playhead)
soundbuddy_test(sse)

# workers, against unreachable platforms : local closed port, unroutable address
soundbuddy_test(shout_uploader)
soundbuddy_test(heartbeat)
soundbuddy_test(feeder)
soundbuddy_test(shout_watcher)

# the session with iTunes in a process of its own, against a fake one : started, stopped, and orphaned by a killed parent
if(WIN32)
    add_executable(fake_music_session support/fake_music_session.cpp)
    target_link_libraries(fake_music_session PRIVATE soundbuddy_tested_core)
    set_target_properties(fake_music_session PROPERTIES RUNTIME_OUTPUT_DIRECTORY ${CMAKE_CURRENT_BINARY_DIR})
    soundbuddy_test(music_session ARGS $<TARGET_FILE:fake_music_session>)
    add_dependencies(test_music_session fake_music_session)
endif()

# messages between the application and its page, checked against the page's types : the test writes them as TypeScript,
# which tsc checks, with the page's compiler options (src/ui/page/tsconfig.json)
set(PAGE_CONTRACT_DIR ${CMAKE_CURRENT_BINARY_DIR}/page_contract)
file(CONFIGURE OUTPUT ${PAGE_CONTRACT_DIR}/tsconfig.json @ONLY CONTENT [=[
{
  "extends": "@PAGE_DIR@/tsconfig.json",
  "compilerOptions": { "types": [] },
  "files": ["contract.ts"],
  "include": []
}
]=])
soundbuddy_test(page_contract ARGS ${PAGE_CONTRACT_DIR}/contract.ts)
target_compile_definitions(test_page_contract PRIVATE PAGE_SOURCE_DIR="${PAGE_DIR}/src")
set_tests_properties(page_contract PROPERTIES FIXTURES_SETUP page_contract)
add_test(NAME page-contract-types COMMAND ${BUN_EXECUTABLE} x --bun tsc -p ${PAGE_CONTRACT_DIR}/tsconfig.json WORKING_DIRECTORY ${PAGE_DIR})
set_tests_properties(page-contract-types PROPERTIES FIXTURES_REQUIRED page_contract)

# updates, through Velopack, which only the app links otherwise
soundbuddy_test(update_checker SOURCES ${PROJECT_SOURCE_DIR}/src/workers/base/UpdateChecker.cpp LIBRARIES velopack)
if(WIN32)
    # the import library refers to "velopack_libc.dll" (see cmake/Velopack.cmake)
    add_custom_command(TARGET test_update_checker POST_BUILD
        COMMAND ${CMAKE_COMMAND} -E copy_if_different ${VELOPACK_LIB} $<TARGET_FILE_DIR:test_update_checker>/velopack_libc.dll
    )
endif()

# what keeps a run of the app away from the session's real data
soundbuddy_test(isolation)

# the real executable, without a window, against a local server standing in for SoundVitrine
add_test(NAME headless COMMAND ${BUN_EXECUTABLE} test ./headless.test.ts WORKING_DIRECTORY ${CMAKE_CURRENT_SOURCE_DIR})
set_tests_properties(headless PROPERTIES ENVIRONMENT
    "SOUNDBUDDY_DEBUG_BUILD=$<CONFIG:Debug>;SOUNDBUDDY_EXE=$<TARGET_FILE:appExec>;SOUNDBUDDY_LIBRARY=${PROJECT_SOURCE_DIR}/deps/ItunesLibraryParser/tests/samples/iTunes Music Library (S).xml"
)

# what a crash of the real executable leaves : Windows only, macOS writing its own crash reports
if(WIN32)
    add_test(NAME crash COMMAND ${BUN_EXECUTABLE} test ./crash.test.ts WORKING_DIRECTORY ${CMAKE_CURRENT_SOURCE_DIR})
    set_tests_properties(crash PROPERTIES ENVIRONMENT "SOUNDBUDDY_EXE=$<TARGET_FILE:appExec>")
endif()

# the real window, which Debug builds open when they start : one test at a time, as it takes the focus.
# Not on GitHub's runners, where WebView2 never shows a page
if(WIN32 AND CMAKE_BUILD_TYPE STREQUAL "Debug" AND NOT DEFINED ENV{CI})
    add_test(NAME window COMMAND ${BUN_EXECUTABLE} test ./window.test.ts WORKING_DIRECTORY ${CMAKE_CURRENT_SOURCE_DIR})
    set_tests_properties(window PROPERTIES
        RUN_SERIAL TRUE
        ENVIRONMENT "SOUNDBUDDY_EXE=$<TARGET_FILE:appExec>;SOUNDBUDDY_LIBRARY=${PROJECT_SOURCE_DIR}/deps/ItunesLibraryParser/tests/samples/iTunes Music Library (S).xml"
    )
endif()

# against public test services (httpbin.org, stream.wikimedia.org) : left out of the default test runs
soundbuddy_test(network LABELS network)
